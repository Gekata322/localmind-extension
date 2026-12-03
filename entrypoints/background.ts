import { defineBackground } from '#imports';

const TAB_CHANGED_MESSAGE = 'localmind:tab-changed';

export default defineBackground(() => {
  // Клик по иконке на панели инструментов открывает боковую панель
  // вместо всплывающего окна.
  void chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => {
      console.error('[LocalMind] setPanelBehavior failed:', error);
    });

  // Уведомляем боковую панель об обновлении/активации вкладки, чтобы она
  // своевременно обновляла контекст текущей страницы. Если панель закрыта,
  // доставка не удалась — молча игнорируем.
  const notifySidePanel = (tabId?: number) => {
    void chrome.runtime
      .sendMessage({ type: TAB_CHANGED_MESSAGE, tabId })
      .catch(() => undefined);
  };

  chrome.tabs.onActivated.addListener((activeInfo) => {
    notifySidePanel(activeInfo.tabId);
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.title) {
      notifySidePanel(tabId);
    }
  });
});
