// Toolbar click / Alt+P: inject the controller into every frame of the tab.
// The injection has to happen in a single executeScript call made directly in
// the click handler, so the user gesture reaches requestPictureInPicture().
// player.js provides the floating window with the volume slider.
// content.js installs itself once per frame (it persists across YouTube's
// in-page navigation) and then toggles Picture-in-Picture.
chrome.action.onClicked.addListener((tab) => {
  if (tab && tab.id != null) toggle({ tabId: tab.id, allFrames: true });
});

function toggle(target) {
  chrome.scripting
    .executeScript({ target, files: ["player.js", "content.js"] })
    .catch((err) => console.warn("PiP Sync: cannot run on this page:", err && err.message));
}

// youtube-menu.js: the user picked "Floating window" in YouTube's own menu.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "togglePip" || !sender.tab) return;
  toggle({ tabId: sender.tab.id, frameIds: [sender.frameId] });
});

// player.js asks to resize its floating window. Chrome lets a page do that only
// after a click, but not an extension. The floating window is the one that is
// always on top; Chrome has at most one.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "setWindowBounds") return;
  (async () => {
    const win = (await chrome.windows.getAll()).find((w) => w.alwaysOnTop);
    if (win) await chrome.windows.update(win.id, message.bounds);
    return !!win;
  })().then(sendResponse, (err) => {
    console.debug("PiP Sync: cannot resize the window", err);
    sendResponse(false);
  });
  return true; // the answer comes later
});
