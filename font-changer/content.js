// Runs in every frame: works out whether the font applies here, and if so loads
// it into the page.
(() => {
  // A page opened during the install can be handed this script twice.
  if (globalThis.fontChangerRunning) return;
  globalThis.fontChangerRunning = true;

  const FAMILY = 'Font Changer Upload';

  let face = null; // The FontFace added to this document.
  let faceId = null;
  let cssOn = false;
  let queue = Promise.resolve();

  // Frames follow the site in the address bar, not their own address.
  function pageHost() {
    const { ancestorOrigins } = location;
    if (!ancestorOrigins.length) return location.hostname;
    try {
      return new URL(ancestorOrigins[ancestorOrigins.length - 1]).hostname;
    } catch {
      return ''; // An opaque origin.
    }
  }

  function appliesHere({ enabled = true, fontId, mode = 'all', sites = [] }) {
    if (!enabled || !fontId) return false;
    if (mode === 'all') return true;
    const host = pageHost();
    return sites.some((site) => host === site || host.endsWith('.' + site));
  }

  async function setCss(on) {
    if (cssOn === on) return;
    if (await chrome.runtime.sendMessage({ type: 'set-css', on })) cssOn = on;
  }

  async function update() {
    const { settings = {} } = await chrome.storage.local.get('settings');
    if (!appliesHere(settings)) {
      await setCss(false);
      if (face) document.fonts.delete(face);
      face = faceId = null;
      return;
    }

    if (faceId !== settings.fontId) {
      const key = 'fontData:' + settings.fontId;
      const { [key]: base64 } = await chrome.storage.local.get(key);
      if (!base64) return;
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      // Built from bytes rather than a URL, so that the page's content
      // security policy can't block it.
      const next = new FontFace(FAMILY, bytes);
      await next.load();
      document.fonts.add(next);
      if (face) document.fonts.delete(face);
      face = next;
      faceId = settings.fontId;
    }
    await setCss(true);
  }

  // One update at a time, so that quick changes finish in order.
  function schedule() {
    queue = queue.then(update).catch(() => {});
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) schedule();
  });
  // Pages kept for the Back button miss changes while they are away.
  addEventListener('pageshow', (event) => {
    if (event.persisted) schedule();
  });
  schedule();
})();
