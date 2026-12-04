/**
 * Готовые действия над статьёй и строки интерфейса (русская локаль).
 */

export const SYSTEM_PROMPT_RU =
  'Ты — LocalMind, локальный ИИ-ассистент внутри браузера. Ты работаешь полностью на устройстве ' +
  'пользователя и не отправляешь данные в интернет. Отвечай на русском языке, кратко и по делу, ' +
  'используя Markdown. Опирайся на предоставленный текст страницы; если информации не хватает — ' +
  'честно скажи об этом.';

export type PromptActionId = 'summary' | 'key-points' | 'simple-explanation';

export interface PromptAction {
  id: PromptActionId;
  label: string;
  /** Полный промпт для первого обращения к странице; {content} заменяется текстом статьи. */
  template: string;
  /** Краткая инструкция для повторного обращения, когда текст уже в контексте диалога. */
  instruction: string;
}

export const PROMPT_ACTIONS: PromptAction[] = [
  {
    id: 'summary',
    label: 'Суть статьи',
    template:
      'Проанализируй текст статьи и коротко передай её суть в 3–5 предложениях. ' +
      'Пиши по-русски, без вступлений и лишних фраз.\n\nТЕКСТ СТАТЬИ:\n{content}',
    instruction: 'Кратко передай суть статьи — 3–5 предложений, без вступлений.',
  },
  {
    id: 'key-points',
    label: 'Главные тезисы',
    template:
      'Извлеки из текста статьи главные тезисы и оформи их как маркированный список из 5–8 пунктов. ' +
      'Каждый пункт — одно законченное предложение. Пиши по-русски.\n\nТЕКСТ СТАТЬИ:\n{content}',
    instruction:
      'Выдели главные тезисы статьи в виде маркированного списка из 5–8 пунктов.',
  },
  {
    id: 'simple-explanation',
    label: 'Объясни просто',
    template:
      'Объясни содержание статьи простым и понятным языком, как для человека, который впервые слышит о теме. ' +
      'Используй бытовые аналогии и избегай терминов, а при необходимости — сразу объясняй их. ' +
      'Пиши по-русски, объём 1–2 абзаца.\n\nТЕКСТ СТАТЬИ:\n{content}',
    instruction:
      'Объясни содержание статьи простыми словами, как для человека без специальных знаний.',
  },
];

export const UI_TEXT = {
  unnamedTab: 'Без названия',
  reading: 'Читаем страницу…',
  noTab: 'Откройте обычную веб-страницу, чтобы начать работу.',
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
  engineNotReady: 'Локальная модель ещё не готова. Подождите несколько секунд.',
  engineError: 'Ошибка локального ИИ-движка',
  emptyState: 'Выберите одно из действий выше — LocalMind проанализирует текущую статью.',
  emptyStateHint: 'Данные обрабатываются локально на вашем устройстве',
  thinking: 'Думает…',
  downloading: 'Загрузка локальной модели',
  downloadHint:
    'Веса модели (~1 ГБ) скачиваются один раз и сохраняются на устройстве — в следующий раз загрузка не потребуется.',
  stop: 'Остановить',
  clear: 'Очистить диалог',
  inputPlaceholder: 'Задайте вопрос по статье…',
  stopped: 'Генерация остановлена',
} as const;

export interface ActionPromptOptions {
  /** Включать ли полный текст статьи в промпт. */
  includeContent: boolean;
  /** Заголовок страницы для краткого промпта. */
  pageTitle?: string;
}

export function buildActionPrompt(
  action: PromptAction,
  content: string,
  options: ActionPromptOptions = { includeContent: true },
): string {
  if (options.includeContent) {
    return action.template.replace('{content}', content);
  }
  const title = options.pageTitle ? `«${options.pageTitle}»` : 'текущей страницы';
  return `${action.instruction} Текст страницы ${title} уже передан ранее в этом диалоге.`;
}

/** Собирает первый пользовательский промпт с контекстом страницы. */
export function buildContextualPrompt(
  question: string,
  pageTitle: string,
  pageUrl: string,
  content: string,
): string {
  return (
    `Контекст страницы «${pageTitle}» (${pageUrl}):\n\n"""\n${content}\n"""\n\n` +
    `Вопрос: ${question}`
  );
}
