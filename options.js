for (const key of ["slider", "resync"]) {
  const box = document.getElementById(key);
  chrome.storage.sync.get({ [key]: true }, (v) => (box.checked = v[key] !== false));
  box.addEventListener("change", () => chrome.storage.sync.set({ [key]: box.checked }));
}
