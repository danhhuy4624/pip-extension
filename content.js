// PiP Sync content controller.
//
// Injected into every frame when the toolbar button (or Alt+P) is pressed.
// The first injection installs a controller that stays alive for the life of
// the document; every injection (including the first) then toggles PiP.
//
// Why the controller exists – the bug this fixes:
// Sites like YouTube are single-page apps. Clicking "next" does not load a new
// page: the player either swaps the media source on the same <video> element
// or puts the next video in a different <video> element. When the tab is in
// the background Chrome keeps the PiP window bound correctly, but when the tab
// is visible next to other windows (split screen / tiled, not fullscreen and
// not minimized) the PiP window keeps showing the old element or a frozen
// frame. The controller watches for track changes and re-binds the floating
// window to whichever video is actually playing:
//   * different element  -> move PiP to it (no user gesture needed while PiP
//                           is already open)
//   * same element, new  -> briefly hand PiP to a hidden placeholder and back,
//     source               which forces Chrome to re-attach the window to the
//                           element's new source
//   * element removed    -> PiP closes; reopen it on the new video using the
//                           gesture of the click that started the next video
//
// By default the video opens in the extension's own window (player.js), which
// has a volume slider. The controller follows video changes there too, but only
// has to point the window at the new video. The steps above are for Chrome's
// window, used where ours is not possible or is turned off in the options.
(() => {
  "use strict";

  if (window.__pipSyncController) {
    window.__pipSyncController.toggle();
    return;
  }

  const TICK_MS = 1000;
  const REACQUIRE_WINDOW_MS = 15000;

  const settings = { resync: true, slider: true };
  const settingsReady = (async () => {
    try {
      chrome.storage.onChanged.addListener((changes) => {
        for (const k in changes) if (k in settings) settings[k] = changes[k].newValue !== false;
      });
      const v = await chrome.storage.sync.get(settings);
      for (const k in settings) settings[k] = v[k] !== false;
    } catch (_) {
      /* storage unavailable: keep defaults */
    }
  })();

  const state = {
    wanted: false, // the user asked for PiP and has not closed it
    video: null, // the element we last put in PiP
    switching: 0, // >0 while we are moving PiP between elements
    srcKey: "", // identity of the source shown when PiP was bound
    needsRebind: false, // source changed under the PiP element
    reacquireUntil: 0, // PiP was lost because the page removed the element
    timer: 0,
  };

  let placeholder = null;
  let player = null; // our own floating window, while it is open
  let opening = false;

  // ---------------------------------------------------------------- helpers

  function allVideos() {
    let out = Array.from(document.querySelectorAll("video"));
    if (out.length <= (placeholder ? 1 : 0)) {
      // Only walk open shadow roots when the light DOM has no videos; it is
      // expensive on large pages such as YouTube.
      out = [];
      const walk = (root) => {
        root.querySelectorAll("*").forEach((el) => {
          if (el instanceof HTMLVideoElement) out.push(el);
          if (el.shadowRoot) walk(el.shadowRoot);
        });
      };
      walk(document);
    }
    return out.filter((v) => v !== placeholder);
  }

  function isPlaying(v) {
    return !!v && !v.paused && !v.ended && v.readyState > 2;
  }

  function visibleArea(v) {
    const r = v.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h;
  }

  function usable(v) {
    return v && v.isConnected && v.readyState > 0 && v !== placeholder;
  }

  function srcKeyOf(v) {
    if (!v) return "";
    return (v.currentSrc || v.src || "") + (v.srcObject ? "|stream" : "");
  }

  // Score a video: playing beats paused, audible beats muted (muted ones are
  // usually hover previews / ads), then bigger visible area wins.
  function score(v) {
    let s = visibleArea(v) + v.videoWidth * v.videoHeight * 0.001;
    if (isPlaying(v)) s += 1e9;
    if (!v.muted && v.volume > 0) s += 1e8;
    return s;
  }

  function bestVideo({ playingOnly = false } = {}) {
    let best = null;
    let bestScore = -1;
    for (const v of allVideos()) {
      if (!usable(v)) continue;
      if (playingOnly && !isPlaying(v)) continue;
      const s = score(v);
      if (s > bestScore) {
        best = v;
        bestScore = s;
      }
    }
    return best;
  }

  function hasActivation() {
    const ua = navigator.userActivation;
    return !ua || ua.isActive; // no API -> just try
  }

  function getPlaceholder() {
    if (placeholder && placeholder.readyState > 0) return Promise.resolve(placeholder);
    return new Promise((resolve, reject) => {
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 9;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, 16, 9);
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("aria-hidden", "true");
      v.style.cssText =
        "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1";
      v.srcObject = canvas.captureStream(1);
      (document.body || document.documentElement).appendChild(v);
      placeholder = v;
      const done = () => resolve(v);
      v.addEventListener("loadedmetadata", done, { once: true });
      v.play().catch(() => {});
      setTimeout(() => (v.readyState > 0 ? done() : reject(new Error("placeholder"))), 1500);
    });
  }

  // ------------------------------------------------------------ PiP actions

  async function enter(v) {
    if (!v) return false;
    if (v.hasAttribute("disablepictureinpicture")) v.removeAttribute("disablepictureinpicture");
    v.disablePictureInPicture = false;
    state.switching++;
    try {
      await v.requestPictureInPicture();
      bind(v);
      return true;
    } catch (err) {
      console.debug("PiP Sync: requestPictureInPicture failed", err);
      return false;
    } finally {
      setTimeout(() => state.switching--, 300);
    }
  }

  const watched = new WeakSet();

  function bind(v) {
    if (!watched.has(v)) {
      watched.add(v);
      v.addEventListener("leavepictureinpicture", onLeave);
    }
    state.video = v;
    state.srcKey = srcKeyOf(v);
    state.needsRebind = false;
    state.reacquireUntil = 0;
  }

  // Same element, new source: bounce PiP through the placeholder so Chrome
  // re-attaches the window to the element's current media.
  async function rebind(v) {
    state.needsRebind = false;
    state.switching++;
    try {
      const ph = await getPlaceholder();
      // Creating the placeholder takes a moment. If the page unloaded the
      // video meanwhile, Chrome would refuse to move the window back to it, so
      // leave the window alone; "loadeddata" triggers another sync.
      if (v.readyState < 2) {
        state.needsRebind = true;
        return;
      }
      // The window may also have been closed or moved in the meantime.
      if (!state.wanted || document.pictureInPictureElement !== v) return;
      await ph.requestPictureInPicture();
      await v.requestPictureInPicture();
      bind(v);
    } catch (err) {
      console.debug("PiP Sync: rebind via placeholder failed", err);
      // Fall back to a plain request on the element.
      try {
        await v.requestPictureInPicture();
        bind(v);
      } catch (_) {
        /* sync() moves the window off the placeholder once a video is ready */
      }
    } finally {
      setTimeout(() => state.switching--, 300);
    }
  }

  // Open our own window. Returns false if this page or video can't use it.
  async function openPlayer(v) {
    const factory = window.__pipSyncPlayer;
    if (!factory || !factory.supported()) return false;
    try {
      player = await factory.open(v, () => {
        player = null;
        // Chrome also closes our window when the page opens a regular one.
        if (document.pictureInPictureElement) return;
        state.wanted = false;
        stopTicking();
      });
      bind(v);
      return true;
    } catch (err) {
      console.debug("PiP Sync: using Chrome's window instead", err);
      return false;
    }
  }

  async function exit() {
    if (player) {
      player.close();
      return;
    }
    state.wanted = false;
    state.reacquireUntil = 0;
    stopTicking();
    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch (_) {}
    }
  }

  // ---------------------------------------------------------- sync logic

  function sync(reason) {
    if (!state.wanted || state.switching > 0) return;
    if (player) {
      syncPlayer();
      return;
    }
    const current = document.pictureInPictureElement;

    if (current && current === placeholder) {
      // A rebind could not move the window back because the page was unloading
      // the video. Left here, the window's buttons would control the blank
      // placeholder, so keep trying (every tick and media event). No gesture is
      // needed while a PiP window is open.
      const v = usable(state.video) ? state.video : bestVideo();
      if (v) enter(v);
      return;
    }

    if (!current) {
      // PiP was lost because the page tore down the element. Re-open it on
      // the new video while we still have the gesture from the user's click.
      if (state.reacquireUntil > Date.now()) {
        const v = bestVideo({ playingOnly: true }) || bestVideo();
        if (v && hasActivation()) enter(v);
      }
      return;
    }

    // A different element is now the main playing video -> move PiP there.
    const best = bestVideo({ playingOnly: true });
    if (best && best !== current && shouldMoveTo(current, best)) {
      enter(best);
      return;
    }

    // Same element but the page loaded a different video into it.
    const key = srcKeyOf(current);
    if (key !== state.srcKey) state.needsRebind = true;
    if (state.needsRebind && settings.resync && current.readyState >= 2) {
      rebind(current);
    } else if (state.needsRebind && !settings.resync) {
      state.srcKey = key;
      state.needsRebind = false;
    }
  }

  // Our own window can be pointed at any video at any time, without a gesture.
  function syncPlayer() {
    const current = player.video;
    const best = bestVideo({ playingOnly: true });
    let target = current;
    if (best && best !== current && shouldMoveTo(current, best)) target = best;
    if (srcKeyOf(current) !== state.srcKey) state.needsRebind = true;
    if ((target !== current || state.needsRebind) && target.readyState >= 2) {
      try {
        player.attach(target);
        bind(target);
        return;
      } catch (err) {
        console.debug("PiP Sync: cannot show this video", err);
      }
    }
    player.refresh();
  }

  function shouldMoveTo(current, candidate) {
    if (!current.isConnected) return true;
    if (!isPlaying(current)) return !candidate.muted || current.muted;
    // Both playing: only move to an audible, at-least-as-large video, so a
    // muted hover preview on the home page never steals the window.
    return !candidate.muted && visibleArea(candidate) >= visibleArea(current);
  }

  function tick() {
    sync("tick");
  }

  function startTicking() {
    if (!state.timer) state.timer = setInterval(tick, TICK_MS);
  }

  function stopTicking() {
    clearInterval(state.timer);
    state.timer = 0;
  }

  // ---------------------------------------------------------- listeners

  // Media events do not bubble, so listen in the capture phase.
  const onMedia = (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || v === placeholder || !state.wanted) return;
    if (e.type === "loadstart" || e.type === "emptied") {
      if (v === (player ? player.video : document.pictureInPictureElement)) state.needsRebind = true;
      return;
    }
    // loadeddata / playing / play
    setTimeout(() => sync(e.type), 0);
  };
  ["loadstart", "emptied", "loadeddata", "playing", "play"].forEach((t) =>
    document.addEventListener(t, onMedia, true)
  );

  document.addEventListener(
    "enterpictureinpicture",
    (e) => {
      const v = e.target;
      if (v === placeholder) return;
      // PiP may also be started by the page or Chrome's own button.
      state.wanted = true;
      bind(v);
      startTicking();
    },
    true
  );

  // Bound elements also get a direct listener: when the page removes the
  // element, Chrome fires leavepictureinpicture on the detached node and the
  // event never reaches document.
  function onLeave(e) {
    const left = e.target;
    if (e.__pipSyncSeen) return;
    e.__pipSyncSeen = true;
    setTimeout(() => {
      if (state.switching > 0 || player || document.pictureInPictureElement) return;
      if (!state.wanted) return;
      if (left.isConnected && state.reacquireUntil < Date.now()) {
        // The user closed the floating window.
        state.wanted = false;
        stopTicking();
        return;
      }
      // The page removed/replaced the element (e.g. next video).
      state.reacquireUntil = Date.now() + REACQUIRE_WINDOW_MS;
      sync("leave");
    }, 50);
  }
  document.addEventListener("leavepictureinpicture", onLeave, true);

  // A fresh click/key gives us a user gesture to reopen PiP if it was lost.
  const onGesture = () => {
    if (state.wanted && state.reacquireUntil > Date.now() && !document.pictureInPictureElement) {
      setTimeout(() => sync("gesture"), 400);
      setTimeout(() => sync("gesture"), 1500);
    }
  };
  window.addEventListener("pointerup", onGesture, true);
  window.addEventListener("keyup", onGesture, true);

  // YouTube fires these on in-page navigation (they reach isolated worlds as
  // DOM events). They only prompt a check: the old video is often still loaded
  // at this point, so the window is refreshed once the source really changes.
  ["yt-navigate-finish", "yt-page-data-updated", "popstate"].forEach((t) =>
    window.addEventListener(t, () => {
      if (!state.wanted) return;
      setTimeout(() => sync(t), 300);
      setTimeout(() => sync(t), 1500);
    })
  );

  document.addEventListener("visibilitychange", () => sync("visibility"));

  // ---------------------------------------------------------- toggle

  async function toggle() {
    if (opening) return;
    if (player) {
      exit();
      return;
    }
    if (document.pictureInPictureElement && document.pictureInPictureElement !== placeholder) {
      exit();
      return;
    }
    // Prefer a playing video. Only the top frame falls back to a paused one,
    // so several frames do not fight over the window.
    const v = bestVideo({ playingOnly: true }) || (window === top ? bestVideo() : null);
    if (!v) return;
    opening = true;
    try {
      await settingsReady;
      state.wanted = true;
      startTicking();
      if (!settings.slider || !(await openPlayer(v))) await enter(v);
    } finally {
      opening = false;
    }
  }

  window.__pipSyncController = { toggle, sync, state };
  toggle();
})();
