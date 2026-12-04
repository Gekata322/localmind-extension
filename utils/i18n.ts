/**
 * UI strings for LocalMind in English and Russian, plus the language
 * preference persisted in chrome.storage.local.
 *
 * The toggle in the side panel header switches every visible label at
 * runtime — prompts sent to the model are localized as well (see prompts.ts).
 */

export type Lang = 'ru' | 'en';

export const LANG_STORAGE_KEY = 'localmind:lang';

export interface UIStrings {
  tagline: string;
  unnamedTab: string;
  reading: string;
  restrictedPage: string;
  extractFailed: string;
  noContent: string;
  engineChecking: string;
  engineChromeAi: string;
  engineWebgpu: string;
  engineNone: string;
  engineNoneHint: string;
  engineError: string;
  emptyResponse: string;
  noEngineError: string;
  emptyState: string;
  emptyStateHint: string;
  thinking: string;
  downloading: string;
  downloadHint: string;
  stop: string;
  send: string;
  clear: string;
  reloadPage: string;
  inputPlaceholder: string;
  stopped: string;
}

const RU: UIStrings = {
  tagline: 'Локальный ИИ-ассистент',
  unnamedTab: 'Без названия',
  reading: 'Читаем страницу…',
  restrictedPage:
    'Эта страница системная (chrome:// или PDF) — извлечение текста недоступно. Откройте обычную статью.',
  extractFailed: 'Не удалось извлечь текст страницы. Обновите страницу и попробуйте снова.',
  noContent: 'На странице не найден текст статьи.',
  engineChecking: 'Проверяем движок…',
  engineChromeAi: 'Chrome AI',
  engineWebgpu: 'WebGPU Local',
  engineNone: 'ИИ недоступен',
  engineNoneHint:
    'Локальный ИИ не найден в этом браузере. Включите Chrome Built-in AI (см. README) ' +
    'или запустите LocalMind в браузере с поддержкой WebGPU.',
  engineError: 'Ошибка локального ИИ-движка',
  emptyResponse: 'движок вернул пустой ответ.',
  noEngineError:
    'Ни встроенный ИИ Chrome, ни WebGPU недоступны в этом браузере. ' +
    'Включите Chrome Built-in AI (см. README) или используйте браузер с поддержкой WebGPU.',
  emptyState: 'Выберите одно из действий выше — LocalMind проанализирует текущую статью.',
  emptyStateHint: 'Данные обрабатываются локально на вашем устройстве',
  thinking: 'Думает…',
  downloading: 'Загрузка локальной модели',
  downloadHint:
    'Веса модели (~1 ГБ) скачиваются один раз и сохраняются на устройстве — ' +
    'в следующий раз загрузка не потребуется.',
  stop: 'Остановить',
  send: 'Отправить',
  clear: 'Очистить диалог',
  reloadPage: 'Перечитать страницу',
  inputPlaceholder: 'Задайте вопрос по статье…',
  stopped: 'Генерация остановлена',
};

const EN: UIStrings = {
  tagline: 'On-device AI assistant',
  unnamedTab: 'Untitled page',
  reading: 'Reading the page…',
  restrictedPage:
    'This is a system page (chrome:// or PDF) — text extraction is unavailable. Open a regular article.',
  extractFailed: "Couldn't extract the page text. Reload the page and try again.",
  noContent: 'No article text found on this page.',
  engineChecking: 'Checking engine…',
  engineChromeAi: 'Chrome AI',
  engineWebgpu: 'WebGPU Local',
  engineNone: 'AI unavailable',
  engineNoneHint:
    'No local AI found in this browser. Enable Chrome Built-in AI (see README) ' +
    'or run LocalMind in a WebGPU-capable browser.',
  engineError: 'Local AI engine error',
  emptyResponse: 'the engine returned an empty response.',
  noEngineError:
    'Neither Chrome Built-in AI nor WebGPU is available in this browser. ' +
    'Enable Chrome Built-in AI (see README) or use a WebGPU-capable browser.',
  emptyState: 'Pick one of the actions above — LocalMind will analyze the current article.',
  emptyStateHint: 'All data is processed locally on your device',
  thinking: 'Thinking…',
  downloading: 'Downloading local model',
  downloadHint:
    'Model weights (~1 GB) are downloaded once and stored on your device — ' +
    'no download will be needed next time.',
  stop: 'Stop',
  send: 'Send',
  clear: 'Clear chat',
  reloadPage: 'Re-read this page',
  inputPlaceholder: 'Ask about this article…',
  stopped: 'Generation stopped',
};

export const UI_TEXT: Record<Lang, UIStrings> = { ru: RU, en: EN };

/** Uses the browser UI language; Russian browsers default to Russian. */
export function detectDefaultLang(): Lang {
  try {
    const uiLanguage = chrome.i18n.getUILanguage();
    if (uiLanguage && uiLanguage.toLowerCase().startsWith('ru')) return 'ru';
  } catch {
    // chrome.i18n may be unavailable in some test contexts — fall through.
  }
  return 'en';
}

/** Reads the persisted preference; falls back to auto-detection. */
export async function loadLang(): Promise<Lang> {
  try {
    const stored = await chrome.storage.local.get(LANG_STORAGE_KEY);
    const value = stored[LANG_STORAGE_KEY];
    return value === 'ru' || value === 'en' ? value : detectDefaultLang();
  } catch {
    return detectDefaultLang();
  }
}

/** Persists the preference so the panel reopens in the chosen language. */
export function saveLang(lang: Lang): void {
  void chrome.storage.local.set({ [LANG_STORAGE_KEY]: lang }).catch(() => undefined);
}
