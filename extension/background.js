/* Настоящий снимок без DevTools-плашки: captureVisibleTab отдаёт реальные
   пиксели видимой области. Длинный пост снимается кусками и склеивается
   в контент-скрипте. Никакого debugger-разрешения — баннера не будет. */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  // рукопожатие: контент-скрипт проверяет, что рядом есть именно наше расширение
  if (msg.type === 'tshot-ping') {
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type !== 'tshot-grab') return;

  const winId = (sender && sender.tab && typeof sender.tab.windowId === 'number')
    ? sender.tab.windowId
    : null;

  const tryCapture = (id) => new Promise((resolve, reject) => {
    const cb = (dataUrl) => {
      const err = chrome.runtime.lastError;
      if (err || !dataUrl) reject(new Error(err ? err.message : 'no data'));
      else resolve(dataUrl);
    };
    try {
      if (id != null) chrome.tabs.captureVisibleTab(id, { format: 'png' }, cb);
      else chrome.tabs.captureVisibleTab({ format: 'png' }, cb);
    } catch (e) { reject(e); }
  });

  // Пробуем сначала активное окно текущего пользователя (null), при неудаче — winId вкладки
  tryCapture(null)
    .catch(() => tryCapture(winId))
    .then((dataUrl) => sendResponse({ dataUrl }))
    .catch((err) => {
      console.error('[TweetShot BG]', err);
      sendResponse({ error: String((err && err.message) || err) });
    });

  return true; // ответ асинхронный
});
