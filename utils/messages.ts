/**
 * Общий протокол обмена сообщениями между side panel, background и
 * content-скриптами LocalMind.
 */

/** Side panel → content script: попросить извлечь текст текущей страницы. */
export const EXTRACT_CONTENT_MSG = 'localmind:extract-content' as const;

/** Background → side panel: активная вкладка обновилась или сменилась. */
export const TAB_CHANGED_MSG = 'localmind:tab-changed' as const;

/** Ответ content-скрипта на запрос извлечения. */
export interface ExtractContentResponse {
  ok: boolean;
  title?: string;
  url?: string;
  content?: string;
  lang?: string;
  error?: string;
}

/** Извлечённый контекст страницы, передаваемый в движок ИИ. */
export interface ExtractedPage {
  title: string;
  content: string;
  url: string;
}

/** Формат ответа chrome.tabs.sendMessage в side panel. */
export type ExtractMessageResult = ExtractContentResponse | undefined;
