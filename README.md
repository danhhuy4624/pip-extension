# PiP Sync – Picture-in-Picture for Videos

A Chrome (Manifest V3) extension, based on Google's picture-in-picture
extension, that pops the video on the current page into a floating window
you can move and resize.

- **Toolbar button** or **Alt+P**: toggles Picture-in-Picture on the main
  video of the tab (the largest playing video, across iframes).
- **Right-click menu on YouTube**: right-click the video and pick **Floating
  window**. Picking it again closes the window.
- Works on YouTube, Vimeo, Netflix and most other sites that use `<video>`.
- **Volume slider**: hover the volume button in the floating window. Scrolling
  over the window or pressing the up and down arrows also changes the volume,
  and clicking the button still mutes.
- **Keeps the video's shape**: the slider window opens without empty bands,
  whether the video is wide, square or vertical. When you drag an edge, it snaps
  back to the video's shape as soon as you stop, and it changes shape when the
  next video has another one. Chrome doesn't let an extension make it larger
  than about a quarter of the screen.
- **Hides the original**: while the slider window is open, the video on the page
  is a black panel saying "Playing in the floating window". It keeps playing
  underneath, because the window shows a live copy of it. Closing the window
  brings the picture back. Chrome's own window does the same.
- On other sites it has no access until you click it (`activeTab`). On
  www.youtube.com it has standing access, because the entry in YouTube's menu has
  to be added by a small script on the page. That script does nothing until you
  right-click.

## Two kinds of floating window

Chrome draws the regular Picture-in-Picture window itself, and extensions can't
add a slider to it. So by default PiP Sync opens its own window (Chrome's
Document Picture-in-Picture), which shows a live copy of the video and controls
the original on the page. It falls back to Chrome's window, without the slider,
for:

- copy-protected video (such as Netflix),
- videos inside an embedded frame,
- video files from another site that Chrome won't let the extension copy.

Chrome always shows a bar with the site's address at the top of the slider
window; extensions can't remove it. Chrome's own window has no such bar.

To always use Chrome's window, turn the slider window off on the options page.

## The fix: PiP stays in sync when you click "next"

With other PiP extensions, if the YouTube tab is **visible** but not full
screen (for example side by side with another window), clicking the next
video leaves the floating window stuck on the old video. YouTube changes
videos without loading a new page: it puts new media into the same `<video>`
element or replaces the element, and the PiP window stays tied to what it was
first given.

Once you start PiP, this extension keeps a small controller on the page that
watches for track changes (media `loadstart`/`play` events and YouTube's
`yt-navigate-finish`). The slider window is simply pointed at the new video.
Chrome's window has to be re-bound:

| What the page does                  | What PiP Sync does                                                         |
| ----------------------------------- | -------------------------------------------------------------------------- |
| New source in the same element      | Moves PiP to a hidden placeholder for a moment and back, so Chrome re-attaches the window to the new media |
| Next video in a different element   | Moves PiP to the new element (no reload of the window)                     |
| Removes the element (PiP closes)    | Reopens PiP on the new video, using the click that started it              |
| You close the floating window       | Stops following: it won't pop back up                                      |

If the page unloads the video during that hand-over, the window would be left on
the placeholder and its buttons would do nothing, so the extension keeps trying
until the window is back on the real video.

Muted hover previews (such as on YouTube's home page) never take the window.

The re-attach step can be turned off on the extension's options page if you
see a flicker you don't want.

## Install (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Pin the extension, open a video, and click the icon (or press Alt+P).

To change the shortcut, go to `chrome://extensions/shortcuts`.

## Files

- `manifest.json`: extension manifest (MV3).
- `background.js`: on toolbar click or shortcut, injects `content.js` into every
  frame. Does the same for the YouTube menu entry, and resizes the floating
  window for `player.js`.
- `content.js`: picks the video, toggles PiP, and keeps it in sync.
- `player.js`: the floating window with the volume slider.
- `youtube-menu.js`: adds "Floating window" to YouTube's right-click menu.
- `options.html`, `options.js`: the re-sync setting.
- `icons/`: toolbar icons.
