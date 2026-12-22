const box = document.getElementById("resync");
chrome.storage.sync.get({ resync: true }, (v) => (box.checked = v.resync !== false));
box.addEventListener("change", () => chrome.storage.sync.set({ resync: box.checked }));
