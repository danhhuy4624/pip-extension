# Font Changer

A Chrome (Manifest V3) extension that shows websites in a font you upload, on
every site or only on the ones you list.

## Install (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this `font-changer` folder.
3. Pin the extension and click its icon.

## Use

- **Upload a font**: TTF, OTF, WOFF or WOFF2, up to 30 MB. You can upload
  several and switch between them. If the popup closes when the file dialog
  opens, use **Open in a tab** and upload there.
- **Only these sites**: add the current site with one click, or type an address.
  `youtube.com` also covers `www.youtube.com` and `music.youtube.com`.
- Changes show up in open tabs right away.

## Good to know

- Icons, code and maths keep their own fonts. Icon fonts are recognised by common
  class names, so an unusual one may still turn into text or boxes.
- Letters missing from your font are shown in your system font.
- Each upload is one font file; Chrome makes bold and italic from it.
- Text drawn as pictures, such as in Google Docs, can't be changed. Chrome also
  keeps extensions out of its own pages and the Chrome Web Store.
- Chrome asks for access to all sites because the font has to be added to each
  page. Fonts and settings stay in this browser; nothing is sent anywhere.
