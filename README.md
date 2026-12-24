# PiP Sync

Watch a video in a small floating window while you do other things on your
computer. PiP Sync is a free extension for Google Chrome. "PiP" is short for
picture-in-picture.


<img width="1591" height="701" alt="Screenshot 2026-12-24 085853" src="https://github.com/user-attachments/assets/48e7aab7-316b-4b0b-9e82-21cbdbbec1ef" />




- **Stays on top** of your other windows, and you can move and resize it.
- **Follows along** when YouTube goes to the next video, instead of getting stuck
  on the old one.
- **Has the controls you need**, including a volume slider.
- **Matches the video's shape**, so there are no black bars around the picture.

It works on YouTube, Vimeo, Netflix and most other video sites.

## Install

1. [Download PiP Sync](https://github.com/danhhuy4624/pip-extension/archive/refs/heads/main.zip)
   and unzip the file. Put the folder somewhere permanent, because Chrome needs it
   to stay there.
2. In Chrome, type `chrome://extensions` in the address bar and press Enter.
3. Turn on **Developer mode** in the top right corner.
4. Click **Load unpacked** and choose the unzipped folder. If Chrome says the
   manifest is missing, choose the folder inside it.
5. Click the puzzle piece next to the address bar, then the pin beside **PiP Sync**,
   so its button is always visible.
6. Refresh any YouTube pages you already had open.

## Use

Play a video, then open the floating window in any of these ways:

- Click the **PiP Sync button** in Chrome's toolbar.
- Press **Alt+P** (**Option+P** on a Mac).
- On YouTube, right-click the video and choose **Floating window**.

Do the same again to close it. Keep the video's tab open while you watch. The video
there turns into a black panel until you close the floating window.

Move your mouse over the floating window to see the controls:

| To                          | Use the mouse                                       | Or press            |
| --------------------------- | --------------------------------------------------- | ------------------- |
| Play or pause               | Click the middle button                             | Space               |
| Go back or ahead 10 seconds | Click a circled arrow                               | Left or right arrow |
| Jump to another moment      | Drag the bar along the bottom                       |                     |
| Change the volume           | Scroll, or point at the speaker and drag its slider | Up or down arrow    |
| Mute                        | Click the speaker                                   | M                   |
| Change video (on YouTube)   | Click previous or next                              |                     |

The keys work after you click the floating window.

## Common questions

**Why is there no volume slider on some videos?**
Copy-protected videos (such as Netflix) and videos embedded in another page open
in Chrome's own, simpler floating window. Its speaker button can only mute.

**Can I remove the bar with the website's address at the top?**
No, Chrome adds it. If you'd rather not see it, you can use Chrome's simpler window
for every video, but you lose the volume slider. Right-click the PiP Sync button,
choose **Options**, and turn off the first setting.

**Why won't the window get any bigger?**
Chrome limits it to about a quarter of your screen.

**Can I change the Alt+P shortcut?**
Yes. Type `chrome://extensions/shortcuts` in the address bar.

**What can it see?**
PiP Sync doesn't collect or send any data. It always has access to YouTube, so it
can add **Floating window** to the right-click menu. On other sites it does nothing
until you open it.

**How do I update it?**
Download it again, replace the old folder with the new one, and click the reload
arrow on PiP Sync's card at `chrome://extensions`. Then refresh your open video pages.

## For developers

This is a Manifest V3 extension with no build step. It is based on Google's
picture-in-picture extension. The comments at the top of each file explain how it
works:

- `background.js`: handles the button and shortcut, and resizes the window.
- `content.js`: finds the video and follows it when the page changes videos.
- `player.js`: draws the floating window and its controls.
- `youtube-menu.js`: adds the entry to YouTube's right-click menu.
- `options.html`, `options.js`: the settings page.
