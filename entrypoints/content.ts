import { defineContentScript } from '#imports';
import { Readability } from '@mozilla/readability';
import { EXTRACT_CONTENT_MSG } from '../utils/messages';

/**
 * Извлечение текста статьи для LocalMind.
 *
 * Скрипт объявлен в манифесте (<all_urls>), но работает исключительно по
 * запросу от боковой панели: слушает сообщение `localmind:extract-content`, парсит
 * клон документа через @mozilla/readability и возвращает очищенный текст,
 * обрезанный до 8 000 символов под локальный контекст модели.
 *
 * Живая страница никогда не изменяется (работаем с отсоединённым клоном),
 * и никакие данные наружу не отправляются.
 */

const MAX_CONTENT_LENGTH = 8000;
const RESTRICTED_PROTOCOLS = ['chrome:', 'chrome-extension:', 'about:', 'edge:', 'opera:', 'moz-extension:', 'view-source:'];

interface ExtractRequest {
  type?: string;
}

interface ExtractSuccess {
  ok: true;
  data: {
    title: string;
    content: string;
    url: string;
  };
}

interface ExtractFailure {
  ok: false;
  error: string;
}

export type ExtractResponse = ExtractSuccess | ExtractFailure;

function isRestrictedPage(): boolean {
  const isPdf = (document.contentType ?? '').toLowerCase().includes('pdf');
  return RESTRICTED_PROTOCOLS.includes(location.protocol) || isPdf;
}

function extractPage(): ExtractResponse {
  try {
    if (isRestrictedPage()) {
      return { ok: false, error: 'restricted-page' } satisfies ExtractResponse;
    }

    const cloned = document.cloneNode(true) as Document;
    const article = new Readability(cloned).parse();
    const rawText = article?.textContent || document.body?.innerText || '';
    const content = rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);

    if (!content) {
      return { ok: false, error: 'no-content' } satisfies ExtractResponse;
    }

    return {
      ok: true,
      data: {
        title: article?.title || document.title || location.hostname,
        content,
        url: location.href,
      },
    } satisfies ExtractResponse;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    } satisfies ExtractResponse;
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',

  main() {
    chrome.runtime.onMessage.addListener((message: ExtractRequest, _sender, sendResponse) => {
      if (message?.type !== EXTRACT_CONTENT_MSG) return false;
      sendResponse(extractPage());
      return false;
    });
  },
});
