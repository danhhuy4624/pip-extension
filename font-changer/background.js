// Adds or removes the font rule in the frame that asks for it.
//
// The rule goes in as a USER stylesheet: its !important beats the page's own
// !important and inline styles, and it also reaches into shadow DOM.

// Elements that draw icons with a font: changing it would show "menu" or an
// empty box where the icon was. Code and maths keep their fonts too.
const KEEP = [
  '[class*="icon" i]',
  '[class*="material-symbols" i]',
  'i[class]',
  '.fa, .fas, .far, .fal, .fab, .fa-solid, .fa-regular, .fa-brands',
  'pre, code, kbd, samp',
  ':is(pre, code, kbd, samp) *',
  'math, math *, .katex *, mjx-container *',
].join(', ');

const CSS = `*:not(${KEEP}) {
  font-family: "Font Changer Upload", system-ui, sans-serif !important;
}`;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'set-css' || !sender.tab) return;
  const injection = {
    target: { tabId: sender.tab.id, documentIds: [sender.documentId] },
    origin: 'USER',
    css: CSS,
  };
  const done = message.on
    ? chrome.scripting.insertCSS(injection)
    : chrome.scripting.removeCSS(injection);
  done.then(
    () => sendResponse(true),
    () => sendResponse(false) // The frame has gone away.
  );
  return true;
});

// Chrome only runs content scripts in pages opened after the install, so start
// them in the tabs that are already open.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'install') return;
  for (const tab of await chrome.tabs.query({})) {
    chrome.scripting
      .executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: ['content.js'],
      })
      .catch(() => {}); // chrome:// pages and the Web Store are off limits.
  }
});
