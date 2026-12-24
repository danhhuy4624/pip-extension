// Adds "Floating window" to the menu YouTube shows when a video is right-clicked.
//
// YouTube replaces Chrome's right-click menu on its player with its own, which
// chrome.contextMenus can't add to, so this runs on YouTube and puts the entry
// into the page. It does nothing until the user right-clicks.
//
// Clicking the entry asks background.js to do the same as the toolbar button.
// The click is what lets the page open the floating window.
(() => {
  "use strict";

  const WAIT_MS = 2000; // YouTube may still be building its menu
  const SVG = "http://www.w3.org/2000/svg";
  // The frame and small window of YouTube's own menu icons, 24x24.
  const ICON =
    "M21 3H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18zm-2-8h-8v6h8z";

  let item = null;
  let search = 0;

  function element(className, ...children) {
    const el = document.createElement("div");
    el.className = className;
    el.append(...children);
    return el;
  }

  function createItem() {
    const svg = document.createElementNS(SVG, "svg");
    for (const [k, v] of Object.entries({ width: 24, height: 24, viewBox: "0 0 24 24" })) {
      svg.setAttribute(k, v);
    }
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", ICON);
    path.setAttribute("fill", "white");
    svg.append(path);

    const el = element(
      "ytp-menuitem",
      element("ytp-menuitem-icon", svg),
      element("ytp-menuitem-label", "Floating window"),
      element("ytp-menuitem-content")
    );
    el.setAttribute("role", "menuitem");
    el.tabIndex = 0;
    el.addEventListener("click", activate);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      activate(e);
    });
    return el;
  }

  function activate(e) {
    // Only the user may open the window, not the page.
    if (!e.isTrusted) return;
    e.stopPropagation();
    closeMenu();
    try {
      chrome.runtime.sendMessage({ type: "togglePip" }).catch(() => {});
    } catch (_) {
      /* the extension was reloaded or updated since this page was opened */
    }
  }

  function closeMenu() {
    const init = { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true };
    item.dispatchEvent(new KeyboardEvent("keydown", init));
  }

  function openMenu() {
    for (const popup of document.querySelectorAll(".ytp-contextmenu")) {
      if (popup.offsetHeight && popup.querySelector(".ytp-menuitem")) return popup;
    }
    return null;
  }

  // YouTube sizes its menu with fixed heights each time it opens it.
  function fit(popup, menu) {
    const height = Math.min(menu.scrollHeight, innerHeight);
    for (const el of [popup, popup.querySelector(".ytp-panel")]) {
      if (el) el.style.height = height + "px";
    }
    const below = popup.getBoundingClientRect().bottom - innerHeight;
    if (below > 0) popup.style.top = popup.offsetTop - below + "px";
  }

  function addItem() {
    const popup = openMenu();
    const menu = popup && popup.querySelector(".ytp-panel-menu");
    if (!menu) return false;
    if (!item) item = createItem();
    if (menu.firstElementChild !== item) menu.prepend(item);
    fit(popup, menu);
    return true;
  }

  document.addEventListener(
    "contextmenu",
    () => {
      const id = ++search;
      const until = performance.now() + WAIT_MS;
      const look = () => {
        if (id !== search || addItem() || performance.now() > until) return;
        requestAnimationFrame(look);
      };
      setTimeout(look, 0); // after YouTube has handled the right-click
    },
    true
  );
})();
