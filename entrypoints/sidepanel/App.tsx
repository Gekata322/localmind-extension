import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ArrowUp,
  FileText,
  Globe,
  Lightbulb,
  Link2Off,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { AIClient, type ChatTurn, type EngineId } from '../../utils/aiEngine';
import {
  EXTRACT_CONTENT_MSG,
  TAB_CHANGED_MSG,
  type ExtractMessageResult,
} from '../../utils/messages';
import {
  buildActionPrompt,
  buildContextualPrompt,
  PROMPT_ACTIONS,
  SYSTEM_PROMPT_RU,
  UI_TEXT,
  type PromptActionId,
} from '../../utils/prompts';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type EngineStatus = 'checking' | EngineId | 'none';
type Phase = 'idle' | 'downloading' | 'generating';
type PageStatus = 'loading' | 'ready' | 'restricted' | 'error' | 'empty';

interface PageInfo {
  title: string;
  url: string;
  faviconUrl: string | null;
  content: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  engine?: EngineId;
}

const ACTION_ICONS: Record<PromptActionId, LucideIcon> = {
  summary: FileText,
  'key-points': ListChecks,
  'simple-explanation': Lightbulb,
};

const ENGINE_LABEL: Record<EngineId, string> = {
  'chrome-ai': UI_TEXT.engineChromeAi,
  'webgpu-local': UI_TEXT.engineWebgpu,
};

/** Пауза перед перечитыванием страницы при уведомлении о смене вкладки. */
const TAB_CHANGED_DEBOUNCE_MS = 600;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function isHttpUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Callback-обёртки над chrome.* — не зависят от поддержки промисов в типах. */
function queryActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      void chrome.runtime.lastError;
      resolve(tabs?.[0]);
    });
  });
}

function sendExtractRequest(tabId: number): Promise<ExtractMessageResult> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, { type: EXTRACT_CONTENT_MSG }, (result: ExtractMessageResult) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message || 'chrome.runtime.lastError'));
      } else {
        resolve(result);
      }
    });
  });
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function EngineBadge({ status }: { status: EngineStatus }) {
  if (status === 'checking') {
    return (
      <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-400">
        <LoaderCircle className="h-3 w-3 animate-spin" />
        {UI_TEXT.engineChecking}
      </span>
    );
  }

  if (status === 'none') {
    return (
      <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-red-500/20 bg-red-500/[0.08] px-2 py-0.5 text-[11px] text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
        {UI_TEXT.engineNone}
      </span>
    );
  }

  const accent =
    status === 'chrome-ai'
      ? 'border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300'
      : 'border-sky-500/20 bg-sky-500/[0.08] text-sky-300';
  const dot = status === 'chrome-ai' ? 'bg-emerald-400' : 'bg-sky-400';

  return (
    <span className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] ${accent}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {ENGINE_LABEL[status]}
    </span>
  );
}

function FaviconIcon({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <Globe className="h-4 w-4 shrink-0 text-zinc-500" />;
  }
  return (
    <img
      src={src}
      alt=""
      className="h-4 w-4 shrink-0 rounded"
      onError={() => setFailed(true)}
    />
  );
}

function PageCard({
  status,
  page,
  busy,
  onReload,
}: {
  status: PageStatus;
  page: PageInfo | null;
  busy: boolean;
  onReload: () => void;
}) {
  if (status === 'ready' && page) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
        <FaviconIcon src={page.faviconUrl} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-medium text-zinc-200">{page.title}</div>
          <div className="truncate text-[10.5px] text-zinc-500">{hostnameOf(page.url)}</div>
        </div>
        <button
          type="button"
          title="Перечитать страницу"
          disabled={busy}
          onClick={onReload}
          className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/5 hover:text-zinc-300 disabled:pointer-events-none disabled:opacity-40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const notice =
    status === 'loading'
      ? {
          icon: <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-zinc-500" />,
          text: UI_TEXT.reading,
          accent: 'text-zinc-400',
        }
      : status === 'restricted'
        ? {
            icon: <Link2Off className="h-4 w-4 shrink-0 text-amber-400" />,
            text: UI_TEXT.restrictedPage,
            accent: 'text-amber-200/90',
          }
        : status === 'empty'
          ? {
              icon: <FileText className="h-4 w-4 shrink-0 text-amber-400" />,
              text: UI_TEXT.noContent,
              accent: 'text-amber-200/90',
            }
          : {
              icon: <TriangleAlert className="h-4 w-4 shrink-0 text-red-400" />,
              text: UI_TEXT.extractFailed,
              accent: 'text-red-200/90',
            };

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
      {notice.icon}
      <p className={`text-[12px] leading-snug ${notice.accent}`}>{notice.text}</p>
    </div>
  );
}

function AssistantMeta({ engine }: { engine?: EngineId }) {
  if (!engine) return null;
  return (
    <div className="mt-1.5 text-[10px] uppercase tracking-wider text-zinc-600">
      {ENGINE_LABEL[engine]}
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md border border-indigo-400/20 bg-indigo-500/15 px-3.5 py-2 text-[13px] leading-relaxed text-indigo-100">
          {message.content}
        </div>
      </div>
    );
  }
  return (
    <div className="markdown-body max-w-full break-words text-[13px] leading-relaxed text-zinc-200">
      <ReactMarkdown>{message.content}</ReactMarkdown>
      <AssistantMeta engine={message.engine} />
    </div>
  );
}

function StreamingBubble({ text, phase }: { text: string; phase: Phase }) {
  return (
    <div className="markdown-body max-w-full break-words text-[13px] leading-relaxed text-zinc-200">
      {text ? (
        <>
          <ReactMarkdown>{text}</ReactMarkdown>
          <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse align-middle bg-violet-300" />
        </>
      ) : (
        <span className="flex items-center gap-2 text-zinc-500">
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          {UI_TEXT.thinking}
        </span>
      )}
    </div>
  );
}

function DownloadOverlay({ progress }: { progress: number }) {
  const percent = Math.round(progress * 100);
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0b0d12]/85 px-8 text-center backdrop-blur-sm">
      <LoaderCircle className="h-7 w-7 animate-spin text-violet-300" />
      <div className="text-sm font-medium text-zinc-100">{UI_TEXT.downloading}</div>
      <div className="text-2xl font-semibold tabular-nums text-violet-300">{percent}%</div>
      <div className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-400 transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500">{UI_TEXT.downloadHint}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const clientRef = useRef<AIClient | null>(null);
  if (!clientRef.current) clientRef.current = new AIClient();
  const client = clientRef.current;

  const [engineStatus, setEngineStatus] = useState<EngineStatus>('checking');
  const [page, setPage] = useState<PageInfo | null>(null);
  const [pageStatus, setPageStatus] = useState<PageStatus>('loading');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');

  const messagesRef = useRef<ChatMessage[]>([]);
  const contextUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reloadTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const busy = phase !== 'idle';
  const engineUsable = engineStatus === 'chrome-ai' || engineStatus === 'webgpu-local';

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /* Определяем доступный движок один раз при открытии панели. */
  useEffect(() => {
    let cancelled = false;
    void client.detectBestEngine().then((detected) => {
      if (!cancelled) setEngineStatus(detected ?? 'none');
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  /* Освобождаем ресурсы движка при размонтировании панели. */
  useEffect(
    () => () => {
      client.dispose();
    },
    [client],
  );

  /* Читаем активную вкладку через content-скрипт. */
  const loadPage = useCallback(async () => {
    setPageStatus('loading');
    try {
      const tab = await queryActiveTab();
      if (!tab?.id) {
        setPage(null);
        setPageStatus('error');
        return;
      }
      if (!isHttpUrl(tab.url)) {
        setPage(null);
        setPageStatus('restricted');
        return;
      }

      const fallbackTitle = tab.title || UI_TEXT.unnamedTab;
      const response = await sendExtractRequest(tab.id);

      if (!response?.ok || !response.content) {
        setPage({
          title: fallbackTitle,
          url: tab.url ?? '',
          faviconUrl: tab.favIconUrl ?? null,
          content: '',
        });
        if (response?.error === 'restricted-page') {
          setPageStatus('restricted');
        } else if (response?.error === 'no-content') {
          setPageStatus('empty');
        } else {
          setPageStatus('error');
        }
        return;
      }

      const nextUrl = response.url || tab.url || '';
      // Новый адрес страницы — следующий вопрос должен получить свежий контекст.
      if (contextUrlRef.current && contextUrlRef.current !== nextUrl) {
        contextUrlRef.current = null;
      }
      setPage({
        title: response.title || fallbackTitle,
        url: nextUrl,
        faviconUrl: tab.favIconUrl ?? null,
        content: response.content,
      });
      setPageStatus('ready');
    } catch {
      setPage(null);
      setPageStatus('error');
    }
  }, []);

  /* Первая загрузка при открытии панели. */
  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  /* Фоновая вкладка сменилась/обновилась — перечитываем контекст (с debounce). */
  useEffect(() => {
    const listener = (message: { type?: string }) => {
      if (message?.type !== TAB_CHANGED_MSG) return;
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        reloadTimerRef.current = null;
        void loadPage();
      }, TAB_CHANGED_DEBOUNCE_MS);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, [loadPage]);

  /* Автопрокрутка чата к свежим сообщениям. */
  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, streamingText, phase, error]);

  const preferredEngine = (): EngineId =>
    engineStatus === 'webgpu-local' ? 'webgpu-local' : 'chrome-ai';

  /* Основной цикл генерации: стриминг ответа выбранного движка. */
  const run = useCallback(
    async (prompt: string) => {
      if (abortRef.current) return;
      setError(null);
      setPhase('generating');
      setStreamingText('');

      const userMessage: ChatMessage = { role: 'user', content: prompt };
      const history: ChatTurn[] = [...messagesRef.current, userMessage];
      setMessages((prev) => [...prev, userMessage]);

      const controller = new AbortController();
      abortRef.current = controller;
      let acc = '';

      try {
        const result = await client.generate(
          SYSTEM_PROMPT_RU,
          history,
          {
            onToken: (token) => {
              setPhase((prev) => (prev === 'downloading' ? 'generating' : prev));
              acc += token;
              setStreamingText(acc);
            },
            signal: controller.signal,
            onProgress: (progress) => {
              setDownloadProgress(progress);
              setPhase('downloading');
            },
            onEngineFallback: (_from, to) => {
              setEngineStatus(to);
            },
          },
          preferredEngine(),
        );

        const finalText = result.text || acc;
        if (finalText.trim()) {
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', content: finalText, engine: result.engine },
          ]);
        } else {
          setError(`${UI_TEXT.engineError}: движок вернул пустой ответ.`);
        }
      } catch (caught) {
        if (controller.signal.aborted) {
          if (acc.trim()) {
            setMessages((prev) => [
              ...prev,
              { role: 'assistant', content: `${acc}\n\n_${UI_TEXT.stopped}._` },
            ]);
          }
        } else {
          setError(toErrorMessage(caught));
        }
      } finally {
        abortRef.current = null;
        setStreamingText(null);
        setPhase('idle');
        setDownloadProgress(0);
      }
    },
    [client, engineStatus],
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const clearChat = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setStreamingText(null);
    setError(null);
    contextUrlRef.current = null;
    void client.reset();
  }, [client]);

  const resizeTextarea = useCallback(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 112)}px`;
  }, []);

  /* Кнопки-действия над статьёй. */
  const runAction = useCallback(
    (actionId: PromptActionId) => {
      const action = PROMPT_ACTIONS.find((item) => item.id === actionId);
      if (!action || !page?.content || busy || !engineUsable) return;
      const includeContent = contextUrlRef.current !== page.url;
      const prompt = buildActionPrompt(action, page.content, {
        includeContent,
        pageTitle: page.title,
      });
      if (includeContent) contextUrlRef.current = page.url;
      void run(prompt);
    },
    [busy, engineUsable, page, run],
  );

  /* Свободный вопрос: первый запрос получает контекст страницы. */
  const submitInput = useCallback(() => {
    const question = input.trim();
    if (!question || busy || !engineUsable) return;

    let prompt = question;
    if (page?.content) {
      if (contextUrlRef.current === page.url) {
        prompt = question;
      } else {
        contextUrlRef.current = page.url;
        prompt = buildContextualPrompt(question, page.title, page.url, page.content);
      }
    }

    setInput('');
    const element = textareaRef.current;
    if (element) element.style.height = 'auto';
    void run(prompt);
  }, [busy, engineUsable, input, page, run]);

  const handleTextareaKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitInput();
    }
  };

  const actionsDisabled = busy || !engineUsable || pageStatus !== 'ready';
  const showEmptyState = messages.length === 0 && streamingText === null && !error;

  return (
    <div className="flex h-full flex-col bg-[#0b0d12]">
      {/* Шапка */}
      <header className="flex items-center gap-2.5 border-b border-white/[0.06] px-3.5 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-b from-violet-500 to-indigo-600 shadow-lg shadow-indigo-950/40">
          <Sparkles className="h-4 w-4 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-zinc-100">LocalMind</div>
          <div className="text-[10px] text-zinc-500">Локальный ИИ-ассистент</div>
        </div>
        <button
          type="button"
          title={UI_TEXT.clear}
          disabled={busy || messages.length === 0}
          onClick={clearChat}
          className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/5 hover:text-zinc-300 disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <EngineBadge status={engineStatus} />
      </header>

      {/* Страница + действия */}
      <div className="space-y-2 px-3.5 pt-3">
        <PageCard status={pageStatus} page={page} busy={busy} onReload={() => void loadPage()} />
        <div className="flex flex-col gap-1.5">
          {PROMPT_ACTIONS.map((action) => {
            const Icon = ACTION_ICONS[action.id];
            return (
              <button
                key={action.id}
                type="button"
                disabled={actionsDisabled}
                onClick={() => runAction(action.id)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-left text-[13px] text-zinc-200 transition-colors hover:border-violet-400/30 hover:bg-violet-500/[0.08] disabled:pointer-events-none disabled:opacity-40"
              >
                <Icon className="h-4 w-4 shrink-0 text-violet-300" />
                <span className="flex-1">{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Чат */}
      <main className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="absolute inset-0 space-y-3 overflow-y-auto px-3.5 py-3">
          {engineStatus === 'none' && (
            <div className="flex gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.07] px-3 py-2.5 text-[12px] leading-relaxed text-amber-200/90">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{UI_TEXT.engineNoneHint}</span>
            </div>
          )}

          {error && (
            <div className="flex gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3 py-2.5 text-[12px] leading-relaxed text-red-200/90">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {showEmptyState && engineStatus !== 'none' && (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-3 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-400/20 bg-gradient-to-b from-violet-500/20 to-indigo-500/10">
                <Sparkles className="h-5 w-5 text-violet-300" />
              </div>
              <p className="max-w-[250px] text-[13px] leading-relaxed text-zinc-400">
                {UI_TEXT.emptyState}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                <ShieldCheck className="h-3.5 w-3.5" />
                {UI_TEXT.emptyStateHint}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <MessageBubble key={`${message.role}-${index}`} message={message} />
          ))}

          {streamingText !== null && <StreamingBubble text={streamingText} phase={phase} />}
        </div>

        {phase === 'downloading' && <DownloadOverlay progress={downloadProgress} />}
      </main>

      {/* Ввод */}
      <footer className="border-t border-white/[0.06] px-3.5 py-3">
        <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 transition-colors focus-within:border-violet-400/40">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              resizeTextarea();
            }}
            onKeyDown={handleTextareaKeyDown}
            placeholder={UI_TEXT.inputPlaceholder}
            className="max-h-28 min-h-[22px] flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
          />
          {busy ? (
            <button
              type="button"
              title={UI_TEXT.stop}
              onClick={stopGeneration}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-500/80 text-white transition-colors hover:bg-red-500"
            >
              <Square className="h-3 w-3" fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              title="Отправить"
              disabled={!input.trim() || !engineUsable}
              onClick={submitInput}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500 text-white transition-colors hover:bg-violet-400 disabled:pointer-events-none disabled:opacity-30"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-zinc-600">
          <ShieldCheck className="h-3 w-3" />
          {UI_TEXT.emptyStateHint}
        </div>
      </footer>
    </div>
  );
}
