/**
 * Ready-made article actions, system prompts and prompt builders
 * for both locales (English and Russian).
 */

import type { Lang } from './i18n';

export const SYSTEM_PROMPTS: Record<Lang, string> = {
  ru:
    'Ты — LocalMind, локальный ИИ-ассистент внутри браузера. Ты работаешь полностью на устройстве ' +
    'пользователя и не отправляешь данные в интернет. Отвечай на русском языке, кратко и по делу, ' +
    'используя Markdown. Опирайся на предоставленный текст страницы; если информации не хватает — ' +
    'честно скажи об этом.',
  en:
    "You are LocalMind, a local AI assistant inside the browser. You run fully on the user's " +
    'device and never send data to the internet. Answer in English, concisely and to the point, ' +
    'using Markdown. Base your answer on the provided page text; if the information is missing, ' +
    'say so honestly.',
};

export type PromptActionId = 'summary' | 'key-points' | 'simple-explanation';

export interface PromptAction {
  id: PromptActionId;
  label: string;
  /** Full prompt for the first request to a page; {content} is replaced with the article text. */
  template: string;
  /** Short instruction for follow-up requests, when the page text is already in the conversation. */
  instruction: string;
}

export const PROMPT_ACTIONS_BY_LANG: Record<Lang, PromptAction[]> = {
  ru: [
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
  ],
  en: [
    {
      id: 'summary',
      label: 'Summarize',
      template:
        'Analyze the article text and briefly convey its essence in 3–5 sentences. ' +
        'Write in English, without preamble and filler phrases.\n\nARTICLE TEXT:\n{content}',
      instruction: 'Briefly summarize the article — 3–5 sentences, without preamble.',
    },
    {
      id: 'key-points',
      label: 'Key points',
      template:
        'Extract the main points from the article text and format them as a bulleted list of 5–8 items. ' +
        'Each item must be one complete sentence. Write in English.\n\nARTICLE TEXT:\n{content}',
      instruction: 'Extract the main points of the article as a bulleted list of 5–8 items.',
    },
    {
      id: 'simple-explanation',
      label: 'Explain simply',
      template:
        'Explain the article content in plain and simple language, as if for a person hearing about ' +
        'the topic for the first time. Use everyday analogies, avoid jargon, and explain terms ' +
        'immediately when they are necessary. Write in English, 1–2 paragraphs.\n\nARTICLE TEXT:\n{content}',
      instruction:
        'Explain the article content in simple words, as for a reader without specialized knowledge.',
    },
  ],
};

export interface ActionPromptOptions {
  /** Include the full article text in the prompt. */
  includeContent: boolean;
  /** Page title for the short follow-up prompt. */
  pageTitle?: string;
  /** Locale for the wording of the follow-up prompt. */
  lang: Lang;
}

export function buildActionPrompt(
  action: PromptAction,
  content: string,
  options: ActionPromptOptions,
): string {
  if (options.includeContent) {
    return action.template.replace('{content}', content);
  }
  if (options.lang === 'en') {
    const title = options.pageTitle ? `"${options.pageTitle}"` : 'the current page';
    return `${action.instruction} The page text for ${title} has already been shared earlier in this conversation.`;
  }
  const title = options.pageTitle ? `«${options.pageTitle}»` : 'текущей страницы';
  return `${action.instruction} Текст страницы ${title} уже передан ранее в этом диалоге.`;
}

/** Builds the first free-form prompt with the page context attached. */
export function buildContextualPrompt(
  question: string,
  pageTitle: string,
  pageUrl: string,
  content: string,
  lang: Lang,
): string {
  if (lang === 'en') {
    return (
      `Page context "${pageTitle}" (${pageUrl}):\n\n"""\n${content}\n"""\n\n` +
      `Question: ${question}`
    );
  }
  return (
    `Контекст страницы «${pageTitle}» (${pageUrl}):\n\n"""\n${content}\n"""\n\n` +
    `Вопрос: ${question}`
  );
}
