// Stored in chrome.storage.local:
//   settings       { enabled, fontId, mode: 'all' | 'only', sites: [host] }
//   fonts          [{ id, name }]
//   fontData:<id>  the font file, as base64
const MAX_BYTES = 30 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

let settings = { enabled: true, fontId: null, mode: 'all', sites: [] };
let fonts = [];
let currentSite = null;
let previewFace = null;
let previewId = null;

const save = () => chrome.storage.local.set({ settings, fonts });

// "https://www.youtube.com/watch?v=1" -> "youtube.com", or null.
function toSite(text) {
  const trimmed = text.trim().replace(/^\*\./, '');
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : 'https://' + trimmed);
    if (!/^https?:$/.test(url.protocol)) return null;
    return url.hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function render() {
  $('enabled').checked = settings.enabled;

  $('picker').hidden = $('preview').hidden = !fonts.length;
  $('font').replaceChildren(
    ...fonts.map(({ id, name }) => new Option(name, id, false, id === settings.fontId))
  );

  document.querySelector(`[name="mode"][value="${settings.mode}"]`).checked = true;
  $('only').hidden = settings.mode !== 'only';
  $('sites').replaceChildren(
    ...settings.sites.map((site) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Remove';
      button.setAttribute('aria-label', `Remove ${site}`);
      button.onclick = () => {
        settings.sites = settings.sites.filter((other) => other !== site);
        update();
      };
      item.append(site, button);
      return item;
    })
  );
  $('add-current').hidden = !currentSite || settings.sites.includes(currentSite);
  $('add-current').textContent = `Add this site (${currentSite})`;
  showPreview();
}

async function showPreview() {
  const id = settings.fontId;
  if (id === previewId) return;
  previewId = id;
  if (previewFace) document.fonts.delete(previewFace);
  previewFace = null;
  if (!id) return;
  const key = 'fontData:' + id;
  const { [key]: base64 } = await chrome.storage.local.get(key);
  if (!base64 || previewId !== id) return;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  previewFace = new FontFace('Preview', bytes);
  document.fonts.add(previewFace);
  $('preview').style.fontFamily = 'Preview, system-ui';
}

function update() {
  render();
  return save();
}

async function addFont(file) {
  $('error').textContent = '';
  if (!file) return;
  if (file.size > MAX_BYTES) {
    $('error').textContent = 'That file is over 30 MB. Try a smaller font.';
    return;
  }
  try {
    await new FontFace('Check', await file.arrayBuffer()).load();
  } catch {
    $('error').textContent = `Chrome can't read ${file.name} as a font. Use a TTF, OTF, WOFF or WOFF2 file.`;
    return;
  }
  try {
    const id = crypto.randomUUID();
    // The file goes in first: pages look for it as soon as the settings change.
    await chrome.storage.local.set({ ['fontData:' + id]: await toBase64(file) });
    fonts.push({ id, name: file.name.replace(/\.[^.]+$/, '') });
    settings.fontId = id;
    await update();
  } catch (error) {
    $('error').textContent = `Couldn't save the font: ${error.message}`;
  }
}

function addSite(site) {
  if (!settings.sites.includes(site)) settings.sites.push(site);
  update();
}

$('enabled').onchange = (event) => {
  settings.enabled = event.target.checked;
  update();
};
$('font').onchange = (event) => {
  settings.fontId = event.target.value;
  update();
};
$('remove').onclick = async () => {
  const id = settings.fontId;
  fonts = fonts.filter((font) => font.id !== id);
  settings.fontId = fonts[0]?.id ?? null;
  await update();
  await chrome.storage.local.remove('fontData:' + id);
};
$('upload').onclick = () => $('file').click();
$('file').onchange = async (event) => {
  await addFont(event.target.files[0]);
  event.target.value = ''; // So that the same file can be picked again.
};
for (const radio of document.querySelectorAll('[name="mode"]')) {
  radio.onchange = () => {
    settings.mode = radio.value;
    update();
  };
}
$('add-current').onclick = () => addSite(currentSite);
$('add').onsubmit = (event) => {
  event.preventDefault();
  const site = toSite($('site').value);
  $('site-error').textContent = site ? '' : 'Enter a site address, such as youtube.com.';
  if (!site) return;
  $('site').value = '';
  addSite(site);
};

document.ondragover = (event) => {
  event.preventDefault();
  document.body.classList.add('dragging');
};
document.ondragleave = () => document.body.classList.remove('dragging');
document.ondrop = (event) => {
  event.preventDefault();
  document.body.classList.remove('dragging');
  addFont(event.dataTransfer.files[0]);
};

async function load() {
  const stored = await chrome.storage.local.get(['settings', 'fonts']);
  settings = { ...settings, ...stored.settings };
  fonts = stored.fonts ?? [];
}

// The popup and the tab can be open together: keep them showing the same thing.
chrome.storage.onChanged.addListener(async (changes) => {
  if (!changes.settings && !changes.fonts) return;
  await load();
  render();
});

(async () => {
  await load();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (/^https?:/.test(tab?.url ?? '')) currentSite = toSite(tab.url);
  render();
})();
