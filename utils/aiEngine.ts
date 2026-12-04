/**
 * AI engine chain for LocalMind.
 *
 * 1. ChromeAIEngine — Chrome Built-in AI (`LanguageModel`, aka Prompt API):
 *    zero download inside the extension, shipped with the browser since
 *    Chrome 138 (available via flags since 131).
 * 2. WebGPUEngine — WebLLM running Qwen2.5-1.5B-Instruct (4-bit) on WebGPU.
 *    Weights are downloaded once and cached on device (`unlimitedStorage`).
 *
 * Both engines run 100% on-device: prompts and page content never leave the
 * machine. The only network traffic possible is the one-time model download.
 */

/* ------------------------------------------------------------------ */
/* Minimal structural typings for the Chrome Built-in AI (Prompt API). */
/* Declared locally so we do not depend on experimental DOM lib        */
/* versions for the still-evolving Prompt API.                         */
/* ------------------------------------------------------------------ */

export type LanguageModelAvailability =
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available'
  | 'readily';

interface LanguageModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LanguageModelDownloadProgressEvent {
  loaded: number;
  total: number;
}

export interface LanguageModelMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: LanguageModelDownloadProgressEvent) => void,
  ): void;
  removeEventListener(
    type: 'downloadprogress',
    listener: (event: LanguageModelDownloadProgressEvent) => void,
  ): void;
}

export interface LanguageModelCreateOptions {
  initialPrompts?: ReadonlyArray<LanguageModelMessage>;
  temperature?: number;
  topK?: number;
  signal?: AbortSignal;
  monitor?: (monitor: LanguageModelMonitor) => void;
}

export interface LanguageModelSession {
  readonly inputQuota: number;
  readonly inputUsage: number;
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming(
    input: string,
    options?: { signal?: AbortSignal },
  ): ReadableStream<string>;
  clone(options?: LanguageModelCreateOptions): Promise<LanguageModelSession>;
  destroy(): void;
}

export interface LanguageModelFactory {
  availability(options?: {
    temperature?: number;
    topK?: number;
  }): Promise<LanguageModelAvailability>;
  create(options?: LanguageModelCreateOptions): Promise<LanguageModelSession>;
}

declare global {
  interface Window {
    LanguageModel?: LanguageModelFactory;
    AI?: { languageModel?: LanguageModelFactory };
  }
}

export function getLanguageModel(): LanguageModelFactory | null {
  const scope = window as Window;
  return scope.LanguageModel ?? scope.AI?.languageModel ?? null;
}

/* ------------------------------------------------------------------ */
/* Engine surface                                                      */
/* ------------------------------------------------------------------ */

export type EngineId = 'chrome-ai' | 'webgpu-local';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface StreamRequest {
  /**
   * Full conversation so far, ending with the newest user turn.
   * The trailing assistant placeholder must NOT be included.
   */
  messages: ReadonlyArray<ChatTurn>;
  systemPrompt: string;
  onToken: (token: string) => void;
  signal?: AbortSignal;
}

export interface AIEngine {
  readonly id: EngineId;
  readonly label: string;
  /** Prepares the engine (downloads weights when required). */
  initialize(onProgress?: (progress: number) => void): Promise<void>;
  /** Streams an answer for the newest user turn in `messages`. */
  stream(request: StreamRequest): Promise<string>;
  /** Stops the current generation as soon as possible. */
  interrupt(): void;
  /** Drops the conversation so the next turn starts fresh. */
  reset(): Promise<void>;
  /** Releases engine resources. */
  dispose(): void;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/* ------------------------------------------------------------------ */
/* Primary engine: Chrome Built-in AI                                  */
/* ------------------------------------------------------------------ */

export class ChromeAIEngine implements AIEngine {
  readonly id: EngineId = 'chrome-ai';
  readonly label = 'Chrome AI';

  private session: LanguageModelSession | null = null;
  private systemPrompt = '';
  /** How many turns of `messages` the session has already consumed. */
  private sentCount = 0;
  private creating: Promise<void> | null = null;

  static async availability(): Promise<LanguageModelAvailability> {
    const factory = getLanguageModel();
    if (!factory) return 'unavailable';
    try {
      return await factory.availability();
    } catch {
      return 'unavailable';
    }
  }

  async initialize(
    onProgress?: (progress: number) => void,
    systemPrompt = '',
  ): Promise<void> {
    if (systemPrompt) this.systemPrompt = systemPrompt;
    if (this.session) return;

    if (!this.creating) {
      const factory = getLanguageModel();
      if (!factory) throw new Error('CHROME_AI_UNAVAILABLE');
      const prompt = this.systemPrompt;
      const progressCb = onProgress;
      this.creating = factory
        .create({
          initialPrompts: prompt
            ? [{ role: 'system', content: prompt }]
            : undefined,
          monitor: (monitor) => {
            monitor.addEventListener('downloadprogress', (event) => {
              if (progressCb && event.total > 0) {
                progressCb(Math.max(0, Math.min(1, event.loaded / event.total)));
              }
            });
          },
        })
        .then((session) => {
          this.session = session;
          this.sentCount = 0;
        });
    }

    try {
      await this.creating;
    } finally {
      this.creating = null;
    }
  }

  private async ensureSession(): Promise<LanguageModelSession> {
    if (!this.session) {
      await this.initialize(undefined, this.systemPrompt);
    }
    if (!this.session) throw new Error('CHROME_AI_UNAVAILABLE');
    return this.session;
  }

  async stream(request: StreamRequest): Promise<string> {
    const session = await this.ensureSession();
    const pending = request.messages.slice(this.sentCount);
    let full = '';

    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    request.signal?.addEventListener('abort', forwardAbort, { once: true });

    try {
      for (const turn of pending) {
        // Assistant turns were produced by this very session, so only user
        // turns need to be sent — the session keeps the conversation memory.
        if (turn.role === 'assistant') {
          this.sentCount += 1;
          continue;
        }
        try {
          const stream = session.promptStreaming(turn.content, {
            signal: controller.signal,
          });
          const reader = stream.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              full += value;
              request.onToken(value);
            }
          }
        } finally {
          // The turn reached the session even if generation was aborted,
          // so keep the counters in sync with the session memory.
          this.sentCount += 1;
        }
      }
      return full;
    } finally {
      request.signal?.removeEventListener('abort', forwardAbort);
    }
  }

  interrupt(): void {
    // Chrome sessions are interrupted through the AbortSignal in stream().
  }

  async reset(): Promise<void> {
    this.sentCount = 0;
    if (this.session) {
      try {
        this.session.destroy();
      } catch {
        // destroy() may throw if the session is already gone — safe to ignore.
      }
      this.session = null;
    }
  }

  dispose(): void {
    void this.reset();
  }
}

/* ------------------------------------------------------------------ */
/* Fallback engine: WebLLM over WebGPU                                 */
/* ------------------------------------------------------------------ */

import * as webllm from '@mlc-ai/web-llm';

const WEBLLM_MODEL_ID = 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC';

type WebLLMEngine = Awaited<ReturnType<typeof webllm.CreateMLCEngine>>;

interface WebLLMChunk {
  choices?: ReadonlyArray<{ delta?: { content?: string | null } }>;
}

function parseProgressFromText(text: string): number {
  const match = /(\d+(?:\.\d+)?)\s*%/.exec(text);
  if (!match) return 0;
  const percent = Number(match[1]) / 100;
  return Math.max(0, Math.min(1, percent));
}

export class WebGPUEngine implements AIEngine {
  readonly id: EngineId = 'webgpu-local';
  readonly label = 'WebGPU Local';

  private engine: WebLLMEngine | null = null;
  private initializing: Promise<void> | null = null;

  static async isWebGPUAvailable(): Promise<boolean> {
    type MinimalGPU = { requestAdapter?: (...args: unknown[]) => Promise<unknown> };
    const nav = navigator as Navigator & { gpu?: MinimalGPU };
    if (!nav.gpu?.requestAdapter) return false;
    try {
      const adapter = await nav.gpu.requestAdapter();
      return adapter != null;
    } catch {
      return false;
    }
  }

  async initialize(onProgress?: (progress: number) => void): Promise<void> {
    if (this.engine) return;
    if (!this.initializing) {
      this.initializing = webllm
        .CreateMLCEngine(WEBLLM_MODEL_ID, {
          initProgressCallback: (report) => {
            if (!onProgress) return;
            const raw =
              typeof report.progress === 'number'
                ? report.progress
                : parseProgressFromText(report.text);
            onProgress(Math.max(0, Math.min(1, raw)));
          },
        })
        .then((engine) => {
          this.engine = engine;
        });
    }

    try {
      await this.initializing;
    } finally {
      this.initializing = null;
    }
  }

  async stream(request: StreamRequest): Promise<string> {
    if (!this.engine) throw new Error('WEBGPU_ENGINE_NOT_INITIALIZED');
    const engine = this.engine;

    const forwardAbort = () => void engine.interruptGenerate();
    request.signal?.addEventListener('abort', forwardAbort, { once: true });

    try {
      const completion = (await engine.chat.completions.create({
        messages: [
          { role: 'system', content: request.systemPrompt },
          ...request.messages.map((turn) => ({
            role: turn.role,
            content: turn.content,
          })),
        ],
        stream: true,
      })) as unknown as AsyncIterable<WebLLMChunk>;

      let full = '';
      for await (const chunk of completion) {
        if (request.signal?.aborted) {
          await engine.interruptGenerate();
          break;
        }
        const delta = chunk.choices?.[0]?.delta?.content ?? '';
        if (delta) {
          full += delta;
          request.onToken(delta);
        }
      }
      return full;
    } finally {
      request.signal?.removeEventListener('abort', forwardAbort);
    }
  }

  interrupt(): void {
    try {
      void this.engine?.interruptGenerate();
    } catch {
      // interruptGenerate() is only valid mid-generation — safe to ignore.
    }
  }

  async reset(): Promise<void> {
    // The engine is stateless: the full (trimmed) history is sent per request.
  }

  dispose(): void {
    this.engine = null;
  }
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

export class AIClient {
  private chrome: ChromeAIEngine | null = null;
  private webgpu: WebGPUEngine | null = null;
  private active: EngineId | null = null;

  get activeEngine(): EngineId | null {
    return this.active;
  }

  private ensureChromeEngine(): ChromeAIEngine {
    if (!this.chrome) this.chrome = new ChromeAIEngine();
    return this.chrome;
  }

  private ensureWebGPUEngine(): WebGPUEngine {
    if (!this.webgpu) this.webgpu = new WebGPUEngine();
    return this.webgpu;
  }

  /** Preloads the WebGPU fallback weights (shows a download progress). */
  async loadWebGPUModel(handlers: {
    onProgress?: (progress: number) => void;
  }): Promise<void> {
    const engine = this.ensureWebGPUEngine();
    await engine.initialize(handlers?.onProgress);
    this.active = 'webgpu-local';
  }

  /**
   * Chooses the engine the panel should advertise BEFORE any download:
   * ready Chrome AI wins; otherwise WebGPU; a still-downloadable Chrome
   * model is last (the browser would fetch ~2 GB of Gemini Nano).
   */
  async detectBestEngine(): Promise<EngineId | null> {
    const chromeAvailability = await ChromeAIEngine.availability();
    if (chromeAvailability === 'available') return 'chrome-ai';
    if (await WebGPUEngine.isWebGPUAvailable()) return 'webgpu-local';
    if (chromeAvailability === 'downloadable' || chromeAvailability === 'downloading') {
      return 'chrome-ai';
    }
    return null;
  }

  /** Chooses the best usable engine, preferring `preferred`. */
  async ensureEngine(
    preferred: EngineId,
    systemPrompt: string,
    onProgress?: (progress: number) => void,
  ): Promise<EngineId> {
    const order: EngineId[] =
      preferred === 'chrome-ai' ? ['chrome-ai', 'webgpu-local'] : ['webgpu-local', 'chrome-ai'];

    for (const engineId of order) {
      try {
        if (engineId === 'chrome-ai') {
          const engine = this.ensureChromeEngine();
          await engine.initialize(onProgress, systemPrompt);
        } else {
          if (!(await WebGPUEngine.isWebGPUAvailable())) {
            throw new Error('WEBGPU_UNAVAILABLE');
          }
          await this.ensureWebGPUEngine().initialize(onProgress);
        }
        this.active = engineId;
        return engineId;
      } catch (error) {
        // Try the next engine in the chain.
        console.warn(`[LocalMind] Engine ${engineId} unavailable:`, describeError(error));
      }
    }
    throw new Error(
      'NO_ENGINE_AVAILABLE: ни встроенный ИИ Chrome, ни WebGPU недоступны в этом браузере.',
    );
  }

  async generate(
    systemPrompt: string,
    messages: ReadonlyArray<ChatTurn>,
    handlers: {
      onToken: (token: string) => void;
      signal?: AbortSignal;
      onProgress?: (progress: number) => void;
      onEngineFallback?: (from: EngineId, to: EngineId, reason: string) => void;
    },
    preferred: EngineId = 'chrome-ai',
  ): Promise<{ text: string; engine: EngineId }> {
    const lastTurn = messages[messages.length - 1];
    if (!lastTurn || lastTurn.role !== 'user') {
      throw new Error('INVALID_MESSAGE_HISTORY: последним сообщением должен быть запрос пользователя.');
    }

    let engineId = await this.ensureEngine(preferred, systemPrompt, handlers.onProgress);

    // One retry on the alternative engine if the primary one breaks mid-run.
    for (;;) {
      try {
        const text =
          engineId === 'chrome-ai'
            ? await this.generateWithChrome(systemPrompt, messages, handlers)
            : await this.generateWithWebGPU(systemPrompt, messages, handlers);
        return { text, engine: engineId };
      } catch (error) {
        if (isAbortError(error)) throw error;
        const other: EngineId = engineId === 'chrome-ai' ? 'webgpu-local' : 'chrome-ai';
        handlers.onEngineFallback?.(engineId, other, describeError(error));
        engineId = other;
        this.active = other;
      }
    }
  }

  private async generateWithChrome(
    systemPrompt: string,
    messages: ReadonlyArray<ChatTurn>,
    handlers: { onToken: (token: string) => void; signal?: AbortSignal },
  ): Promise<string> {
    const engine = this.ensureChromeEngine();
    await engine.initialize(undefined, systemPrompt);
    return engine.stream({
      messages,
      systemPrompt,
      onToken: handlers.onToken,
      signal: handlers.signal,
    });
  }

  private async generateWithWebGPU(
    systemPrompt: string,
    messages: ReadonlyArray<ChatTurn>,
    handlers: { onToken: (token: string) => void; signal?: AbortSignal },
  ): Promise<string> {
    const engine = this.ensureWebGPUEngine();
    await engine.initialize();
    return engine.stream({
      messages,
      systemPrompt,
      onToken: handlers.onToken,
      signal: handlers.signal,
    });
  }

  /** Drops the whole dialog: resets the stateful Chrome session. */
  async reset(): Promise<void> {
    if (this.chrome) await this.chrome.reset();
    if (this.webgpu) await this.webgpu.reset();
  }

  /** Releases engine resources (called when the panel unmounts). */
  dispose(): void {
    this.chrome?.dispose();
    this.webgpu?.dispose();
    this.active = null;
  }
}
