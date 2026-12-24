// PiP Sync's own floating window (Document Picture-in-Picture).
//
// Chrome draws the regular video Picture-in-Picture window itself, and its
// volume button can only mute. This window is drawn here, so it can have a
// volume slider. The page's video stays where it is: the window shows a live
// copy of its picture (captureStream) and the controls act on the original,
// which also keeps playing the sound.
//
// content.js decides which video to show and falls back to Chrome's window
// where this one is not possible (iframes, copy-protected video).
(() => {
  "use strict";
  if (window.__pipSyncPlayer) return;

  const SKIP_S = 10;
  const VOLUME_STEP = 0.05;
  const SETTLE_MS = 3000;
  const LOAD_MS = 10000;

  const CSS = `
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; height: 100vh; overflow: hidden; background: #000; color: #fff;
      font: 12px system-ui, sans-serif; user-select: none; }
    video, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
    [hidden] { display: none !important; }
    .ui { position: absolute; inset: 0; opacity: 0; transition: opacity .15s;
      background: linear-gradient(transparent 40%, rgba(0,0,0,.75)), rgba(0,0,0,.25); }
    body:hover .ui, .ui:focus-within, body.paused .ui { opacity: 1; }
    .center { position: absolute; inset: 0 0 44px; display: flex; align-items: center;
      justify-content: center; gap: 12px; }
    .bottom { position: absolute; left: 12px; right: 12px; bottom: 6px; }
    .row { display: flex; align-items: center; height: 32px; }
    .time { flex: 1; white-space: nowrap; font-variant-numeric: tabular-nums; }
    button { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0;
      border-radius: 50%; background: none; color: inherit; cursor: pointer; }
    button:hover { background: rgba(255,255,255,.2); }
    button.play { width: 44px; height: 44px; background: rgba(255,255,255,.25); }
    button.play:hover { background: rgba(255,255,255,.4); }
    :focus-visible { outline: 2px solid #a8c7fa; outline-offset: 1px; }
    svg { width: 20px; height: 20px; fill: currentColor; pointer-events: none; }
    .skip svg { width: 26px; height: 26px; }
    .play svg { width: 26px; height: 26px; }
    input { appearance: none; display: block; margin: 0; height: 16px; background: none; cursor: pointer; }
    input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px;
      background: linear-gradient(to right, #a8c7fa var(--fill, 0%), rgba(255,255,255,.35) var(--fill, 0%)); }
    input::-webkit-slider-thumb { appearance: none; width: 12px; height: 12px; margin-top: -4px;
      border-radius: 50%; background: #a8c7fa; }
    .seek { width: 100%; }
    .volume { display: flex; align-items: center; border-radius: 16px; }
    .volume input { width: 0; opacity: 0; transition: width .15s, opacity .15s; }
    .volume:hover, .volume:focus-within { background: rgba(0,0,0,.4); }
    .volume:hover input, .volume:focus-within input { width: 84px; opacity: 1; margin: 0 6px 0 8px; }
    .level { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); padding: 4px 10px;
      border-radius: 12px; background: rgba(0,0,0,.7); opacity: 0; transition: opacity .2s; }
    .level.on { opacity: 1; }
  `;

  // The "10" inside the circled arrows; keep in step with SKIP_S.
  const TEN =
    "M10.89 16h-.85v-3.26l-1.01.31v-.69l1.77-.63h.09V16zm4.28-1.76c0 .32-.03.6-.1.82s-.17.42-.29.57-.28.26-.45.33-.37.1-.59.1-.41-.03-.59-.1-.33-.18-.46-.33-.23-.34-.3-.57-.11-.5-.11-.82v-.74c0-.32.03-.6.1-.82s.17-.42.29-.57.28-.26.45-.33.37-.1.59-.1.41.03.59.1.33.18.46.33.23.34.3.57.11.5.11.82v.74zm-.85-.86c0-.19-.01-.35-.04-.48s-.07-.23-.12-.31-.11-.14-.19-.17-.16-.05-.25-.05-.18.02-.25.05-.14.09-.19.17-.09.18-.12.31-.04.29-.04.48v.97c0 .19.01.35.04.48s.07.24.12.32.11.14.19.17.16.05.25.05.18-.02.25-.05.14-.09.19-.17.09-.19.11-.32.04-.29.04-.48v-.97z";

  const ICONS = {
    play: "M8 5v14l11-7z",
    pause: "M6 5h4v14H6zM14 5h4v14h-4z",
    back: "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" + TEN,
    forward: "M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z" + TEN,
    previous: "M6 6h2v12H6zM18 18V6l-8.5 6z",
    next: "M16 6h2v12h-2zM6 18l8.5-6L6 6z",
    high: "M3 9v6h4l5 5V4L7 9zM16.5 12A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
    low: "M3 9v6h4l5 5V4L7 9zM16.5 12A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z",
    muted: "M3 9v6h4l5 5V4L7 9zM21 9.4 19.6 8 17.5 10.1 15.4 8 14 9.4l2.1 2.1L14 13.6 15.4 15l2.1-2.1L19.6 15l1.4-1.4-2.1-2.1z",
  };

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function formatTime(s) {
    s = Math.max(0, Math.floor(s || 0));
    const pad = (n) => String(n).padStart(2, "0");
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return (h ? h + ":" + pad(m) : m) + ":" + pad(s % 60);
  }

  // Previous/next only exist where the site has buttons for them (YouTube).
  function siteButton(name) {
    const el = document.querySelector(`.ytp-${name === "previous" ? "prev" : name}-button`);
    return el && getComputedStyle(el).display !== "none" ? el : null;
  }

  // Throws where Chrome does not allow copying the picture: copy-protected
  // video, or media from another site without permission headers.
  function capture(v) {
    if (v.mediaKeys) throw new DOMException("copy-protected video", "NotSupportedError");
    return v.captureStream();
  }

  // ---------------------------------------------------------------- cover
  //
  // While the window is open, the page's video shows a black panel, so the same
  // picture isn't moving in two places. The video has to keep playing: pausing
  // it would freeze the copy too. So its picture is moved out of its own box,
  // which doesn't affect the copy, the page's layout or the video's controls.

  const COVER_IMAGE =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="72" viewBox="0 0 280 72">
        <path fill="#aaa" transform="translate(124 4) scale(1.33)" d="M21 3H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18zm-2-8h-8v6h8z"/>
        <text x="140" y="62" fill="#aaa" font-family="system-ui, sans-serif" font-size="15" text-anchor="middle">Playing in the floating window</text>
      </svg>`
    );
  const COVER_STYLE = {
    "object-position": "0 -100000px",
    "background-color": "#000",
    "background-image": `url("${COVER_IMAGE}")`,
    "background-position": "center",
    "background-repeat": "no-repeat",
    "background-size": "min(280px, 80%) auto",
  };

  // Returns a function that puts the video's own styles back.
  function cover(v) {
    const old = Object.keys(COVER_STYLE).map((name) => [
      name,
      v.style.getPropertyValue(name),
      v.style.getPropertyPriority(name),
    ]);
    for (const name in COVER_STYLE) v.style.setProperty(name, COVER_STYLE[name], "important");
    return () => {
      for (const [name, value, priority] of old) {
        if (value) v.style.setProperty(name, value, priority);
        else v.style.removeProperty(name);
      }
    };
  }

  // ---------------------------------------------------------------- window size
  //
  // The window should have the shape of the video, so there are no empty bands.
  // Sizes here are of the picture area, without the bar Chrome draws on top.

  const DEFAULT_AREA = 480 * 270;
  // Chrome's limits for a size set by an extension, with its bar and borders.
  const MIN_WIDTH = 240;
  const MAX_SIDE = 0.8; // of the screen's width and height
  const MAX_AREA = 0.25; // of the screen's area
  const RESIZE_END_MS = 120; // no size change for this long: the drag is over
  const SIZE_KEY = "pipSyncWindowSize";

  const ratioOf = (v) => (v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9);

  // A pixel or two is rounding, also between the qualities of one video.
  const fits = (size, ratio) =>
    Math.abs(size.width - size.height * ratio) <= 2 || Math.abs(size.height - size.width / ratio) <= 2;

  // The size of shape `ratio` nearest to `width` that Chrome allows. Going over
  // its limits would make Chrome pick a size of a slightly different shape.
  function sizeFor(ratio, width, frame) {
    const maxWidth = screen.availWidth * MAX_SIDE - frame.width;
    const maxHeight = screen.availHeight * MAX_SIDE - frame.height;
    // The w for which (w + frame.width) * (w / ratio + frame.height) = area.
    const area = screen.availWidth * screen.availHeight * MAX_AREA;
    const b = frame.width + frame.height * ratio;
    const c = (frame.width * frame.height - area) * ratio;
    const areaWidth = (Math.sqrt(b * b - 4 * c) - b) / 2;
    const w = Math.min(Math.max(width, MIN_WIDTH), maxWidth, maxHeight * ratio, areaWidth);
    return { width: Math.round(w), height: Math.round(w / ratio) };
  }

  // Chrome reopens the window at its last place and size, per tab and site.
  // sessionStorage lives just as long, so it tells us what that size will be.
  function loadSize() {
    try {
      const size = JSON.parse(sessionStorage.getItem(SIZE_KEY));
      return size && size.width > 0 && size.height > 0 ? size : null;
    } catch (_) {
      return null;
    }
  }

  function saveSize(size) {
    try {
      sessionStorage.setItem(SIZE_KEY, JSON.stringify(size));
    } catch (_) {
      /* storage blocked: the window just opens at its default size */
    }
  }

  // Opens the window on `video`. Rejects if that is not possible here.
  // `onClose` runs once when the window goes away, whoever closed it.
  async function open(video, onClose) {
    let stream = capture(video);
    const ratio = ratioOf(video);
    const last = loadSize();
    const area = last ? last.width * last.height : DEFAULT_AREA;
    let win;
    try {
      win = await documentPictureInPicture.requestWindow({
        ...sizeFor(ratio, Math.sqrt(area * ratio), { width: 16, height: 48 }),
        // The last size would be wrong for a video of another shape.
        preferInitialWindowPlacement: !(last && fits(last, ratio)),
      });
    } catch (err) {
      stopStream();
      throw err;
    }
    const doc = win.document;

    let source = null; // the page's video being shown and controlled
    let unbind = null; // removes the listeners on it
    let uncover = null; // shows its picture on the page again
    let chosen = null; // volume picked in this window, kept for the next video
    let settleUntil = 0; // the page may reset the volume until then
    let levelTimer = 0;
    let fitted = null; // last bounds at which the window had the video's shape
    let resizeTimer = 0;

    // -------------------------------------------------------------- layout

    const sheet = new win.CSSStyleSheet();
    sheet.replaceSync(CSS);
    doc.adoptedStyleSheets = [sheet];

    function el(tag, className, ...children) {
      const e = doc.createElement(tag);
      if (className) e.className = className;
      e.append(...children);
      return e;
    }

    function setIcon(btn, icon, label) {
      if (btn.dataset.icon !== icon) {
        const ns = "http://www.w3.org/2000/svg";
        const svg = doc.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        const path = doc.createElementNS(ns, "path");
        path.setAttribute("d", ICONS[icon]);
        svg.append(path);
        btn.replaceChildren(svg);
        btn.dataset.icon = icon;
      }
      btn.title = label;
      btn.setAttribute("aria-label", label);
    }

    function button(className, icon, label, onClick) {
      const b = el("button", className);
      setIcon(b, icon, label);
      b.addEventListener("click", onClick);
      return b;
    }

    function slider(className, label, max, step, onInput) {
      const i = el("input", className);
      i.type = "range";
      i.min = 0;
      i.max = max;
      i.step = step;
      i.setAttribute("aria-label", label);
      i.addEventListener("input", () => onInput(Number(i.value)));
      return i;
    }

    function setSlider(input, value) {
      input.value = value;
      input.style.setProperty("--fill", (100 * value) / (Number(input.max) || 1) + "%");
    }

    const picture = el("video");
    picture.muted = true; // the sound comes from the page's own video
    // A paused video sends no frames, so its still picture is drawn here.
    const still = el("canvas");
    const previous = button("", "previous", "Previous video", () => clickSite("previous"));
    const next = button("", "next", "Next video", () => clickSite("next"));
    const play = button("play", "play", "Play", togglePlay);
    const seek = slider("seek", "Position", 0, "any", (t) => {
      source.currentTime = t;
      showTime();
    });
    const time = el("div", "time");
    const mute = button("mute", "high", "Mute", toggleMute);
    const volume = slider("", "Volume", 1, 0.01, setVolume);
    const level = el("div", "level");

    doc.title = document.title;
    doc.body.append(
      picture,
      still,
      el(
        "div",
        "ui",
        el(
          "div",
          "center",
          previous,
          button("skip", "back", `Back ${SKIP_S} seconds`, () => skip(-SKIP_S)),
          play,
          button("skip", "forward", `Forward ${SKIP_S} seconds`, () => skip(SKIP_S)),
          next
        ),
        el("div", "bottom", seek, el("div", "row", time, el("div", "volume", volume, mute)))
      ),
      level
    );

    // ------------------------------------------------------------ controls

    function togglePlay() {
      if (source.paused || source.ended) source.play().catch(() => {});
      else source.pause();
    }

    function skip(seconds) {
      const end = Number.isFinite(source.duration) ? source.duration : Infinity;
      source.currentTime = clamp(source.currentTime + seconds, 0, end);
      showTime();
    }

    function clickSite(name) {
      const b = siteButton(name);
      if (b) b.click();
    }

    function setVolume(value) {
      const v = clamp(Math.round(value * 100) / 100, 0, 1);
      chosen = { volume: v, muted: v === 0 };
      applyChosen();
      flashLevel();
    }

    function toggleMute() {
      const silent = source.muted || source.volume === 0;
      // Unmuting at zero would stay silent, so go to an audible level.
      chosen = { volume: silent ? source.volume || 0.5 : source.volume, muted: !silent };
      applyChosen();
      flashLevel();
    }

    function applyChosen() {
      source.volume = chosen.volume;
      source.muted = chosen.muted;
      showVolume();
    }

    function flashLevel() {
      level.textContent = source.muted ? "Muted" : Math.round(source.volume * 100) + "%";
      level.classList.add("on");
      clearTimeout(levelTimer);
      levelTimer = setTimeout(() => level.classList.remove("on"), 900);
    }

    // ------------------------------------------------------------- display

    function showTime() {
      const d = source.duration;
      const finite = Number.isFinite(d) && d > 0;
      seek.hidden = !finite;
      if (finite) {
        seek.max = d;
        setSlider(seek, source.currentTime);
      }
      time.textContent = finite
        ? `${formatTime(source.currentTime)} / ${formatTime(d)}`
        : d === Infinity
          ? "Live"
          : "";
    }

    function showPlaying() {
      const paused = source.paused || source.ended;
      setIcon(play, paused ? "play" : "pause", paused ? "Play" : "Pause");
      doc.body.classList.toggle("paused", paused);
      if (paused) drawStill();
    }

    function showVolume() {
      const v = source.muted ? 0 : source.volume;
      setSlider(volume, v);
      volume.setAttribute("aria-valuetext", Math.round(v * 100) + "%");
      setIcon(mute, v === 0 ? "muted" : v < 0.5 ? "low" : "high", v === 0 ? "Unmute" : "Mute");
    }

    function showSiteButtons() {
      previous.hidden = !siteButton("previous");
      next.hidden = !siteButton("next");
    }

    function drawStill() {
      if (source.readyState < 2 || !source.videoWidth) return;
      still.width = source.videoWidth;
      still.height = source.videoHeight;
      still.getContext("2d").drawImage(source, 0, 0);
      still.hidden = false;
    }

    // Uncover the live picture once it really has a new frame.
    function hideStillOnFrame() {
      picture.requestVideoFrameCallback(() => {
        if (!source.paused) still.hidden = true;
      });
    }

    function onVolumeChange() {
      if (chosen && (source.volume !== chosen.volume || source.muted !== chosen.muted)) {
        if (Date.now() < settleUntil) {
          // The page is setting up the next video with its own volume.
          applyChosen();
          return;
        }
        // Changed on the page itself: follow it.
        chosen = { volume: source.volume, muted: source.muted };
      }
      showVolume();
    }

    // -------------------------------------------------------------- source

    function stopStream() {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }

    // Show `v`. Also called for the same element when it gets a new source,
    // because the old copy stops at the end of the old source.
    function attach(v) {
      if (source) {
        const fresh = capture(v); // may throw: keep the old state then
        stopStream();
        stream = fresh;
        settleUntil = Date.now() + SETTLE_MS;
      }
      if (unbind) unbind();
      if (uncover) uncover();
      source = v;
      uncover = cover(v);

      const events = {
        timeupdate: showTime,
        durationchange: showTime,
        seeked: () => {
          showTime();
          if (source.paused) drawStill();
        },
        play: showPlaying,
        playing: () => {
          showPlaying();
          hideStillOnFrame();
        },
        pause: showPlaying,
        ended: showPlaying,
        volumechange: onVolumeChange,
        resize: fitWindow, // the picture's size changed
        // The next video starts loading; attach() follows once it is ready.
        emptied: () => (settleUntil = Date.now() + LOAD_MS),
      };
      for (const t in events) v.addEventListener(t, events[t]);
      unbind = () => {
        for (const t in events) v.removeEventListener(t, events[t]);
      };

      picture.srcObject = stream;
      picture.play().catch(() => {});
      drawStill();
      hideStillOnFrame();
      if (chosen) applyChosen();
      refresh();
      fitWindow();
    }

    function refresh() {
      doc.title = document.title;
      showTime();
      showPlaying();
      showVolume();
      showSiteButtons();
    }

    // -------------------------------------------------------------- window

    const bounds = () => ({ x: win.screenX, y: win.screenY, width: win.innerWidth, height: win.innerHeight });

    function noteBounds() {
      const now = bounds();
      if (!now.width || !now.height) return;
      saveSize({ width: now.width, height: now.height });
      if (fits(now, ratioOf(source))) fitted = now;
    }

    // Correcting the size during a drag would fight the mouse, so wait until it
    // stops.
    function onResize() {
      noteBounds();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(fitWindow, RESIZE_END_MS);
    }

    // Give the window the video's shape, after the user resized it or when a
    // video of another shape starts.
    async function fitWindow() {
      if (!source.videoWidth) return;
      const ratio = ratioOf(source);
      const now = bounds();
      if (!now.width || !now.height || fits(now, ratio)) return;
      const resized = fitted && (now.width !== fitted.width || now.height !== fitted.height);

      // Same area for a video of another shape. If the user resized the window,
      // keep the side they changed the most.
      let width = Math.sqrt(now.width * now.height * ratio);
      if (resized) {
        const byWidth = Math.abs(Math.log(now.width / fitted.width));
        const byHeight = Math.abs(Math.log(now.height / fitted.height));
        width = byWidth >= byHeight ? now.width : now.height * ratio;
      }
      const frame = { width: win.outerWidth - now.width, height: win.outerHeight - now.height };
      const size = sizeFor(ratio, width, frame);

      // Which edges stay: those the user did not drag, or else those nearest to
      // the side of the screen the window is on. Always keep it on the screen.
      const place = (pos, side, screenPos, screenSide) => {
        const end = now[pos] + now[side];
        const keepEnd = resized
          ? Math.abs(now[pos] - fitted[pos]) > 2 && Math.abs(end - fitted[pos] - fitted[side]) <= 2
          : now[pos] + end > 2 * screenPos + screenSide;
        const start = keepEnd ? end - size[side] : now[pos];
        return Math.max(screenPos, Math.min(start, screenPos + screenSide - size[side] - frame[side]));
      };
      const s = win.screen;
      await setBounds({
        left: Math.round(place("x", "width", s.availLeft, s.availWidth)),
        top: Math.round(place("y", "height", s.availTop, s.availHeight)),
        width: size.width + frame.width,
        height: size.height + frame.height,
      });
    }

    // The page itself may only resize the window right after a click or key
    // press; background.js can do it at any time.
    async function setBounds(b) {
      try {
        if (await chrome.runtime.sendMessage({ type: "setWindowBounds", bounds: b })) return;
      } catch (_) {
        /* the extension was reloaded or updated since this page was opened */
      }
      if (!win.navigator.userActivation.isActive) return;
      try {
        win.resizeTo(b.width, b.height);
      } catch (err) {
        console.debug("PiP Sync: cannot resize the window", err);
      }
    }

    win.addEventListener("resize", onResize);
    // Another chance when background.js could not do it. On window, so these run
    // after the controls have handled the event.
    win.addEventListener("click", fitWindow);
    win.addEventListener("keydown", fitWindow);

    doc.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!e.deltaY) return;
        const now = source.muted ? 0 : source.volume;
        setVolume(now + (e.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP));
      },
      { passive: false }
    );

    doc.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const now = source.muted ? 0 : source.volume;
      const onButton = e.target.localName === "button";
      if (e.key === "ArrowUp") setVolume(now + VOLUME_STEP);
      else if (e.key === "ArrowDown") setVolume(now - VOLUME_STEP);
      else if (e.key === "ArrowLeft" && e.target !== volume) skip(-SKIP_S);
      else if (e.key === "ArrowRight" && e.target !== volume) skip(SKIP_S);
      else if (e.key === "m") toggleMute();
      else if (e.key === " " && !onButton) togglePlay();
      else return;
      e.preventDefault();
    });

    win.addEventListener(
      "pagehide",
      () => {
        clearTimeout(levelTimer);
        clearTimeout(resizeTimer);
        if (unbind) unbind();
        if (uncover) uncover();
        stopStream();
        onClose();
      },
      { once: true }
    );

    attach(video);
    noteBounds();

    return {
      get video() {
        return source;
      },
      attach,
      refresh() {
        refresh();
        noteBounds(); // moving the window sends no event
      },
      close: () => win.close(),
    };
  }

  window.__pipSyncPlayer = {
    // Chrome only allows this kind of window from the top page.
    supported: () => window === top && "documentPictureInPicture" in window,
    open,
  };
})();
