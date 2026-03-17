// popup.js
const enabledEl = document.getElementById("enabled");
const statusEl = document.getElementById("status");

function setStatus(on) {
  statusEl.textContent = on ? "사용 중" : "중지됨";
  statusEl.style.borderColor = on ? "#4caf50" : "#f44336";
  statusEl.style.color = on ? "#2e7d32" : "#b71c1c";
}

chrome.storage.local.get({ enabled: true }, ({ enabled }) => {
  enabledEl.checked = enabled;
  setStatus(enabled);
});

enabledEl.addEventListener("change", () => {
  const enabled = enabledEl.checked;
  chrome.storage.local.set({ enabled }, () => setStatus(enabled));
});
