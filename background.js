// Toolbar click / Alt+P: inject the controller into every frame of the tab.
// The injection has to happen in a single executeScript call made directly in
// the click handler, so the user gesture reaches requestPictureInPicture().
// player.js provides the floating window with the volume slider.
// content.js installs itself once per frame (it persists across YouTube's
// in-page navigation) and then toggles Picture-in-Picture.
chrome.action.onClicked.addListener((tab) => {
  if (!tab || tab.id == null) return;
  chrome.scripting
    .executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ["player.js", "content.js"],
    })
    .catch((err) => console.warn("PiP Sync: cannot run on this page:", err && err.message));
});
