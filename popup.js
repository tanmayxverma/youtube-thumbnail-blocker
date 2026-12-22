const DEFAULTS = { thumbMode: "lock", titleFormat: "lowercase", whitelist: [] };
const $ = s => document.querySelector(s);
let cfg = { ...DEFAULTS };

function keyFromHref(href) {
  try {
    const u = new URL(href);
    const seg = decodeURIComponent(u.pathname).split("/").filter(Boolean);
    if (seg[0] && seg[0].startsWith("@")) return seg[0].toLowerCase();
    if (["channel", "c", "user"].includes(seg[0]) && seg[1]) return (seg[0] + "/" + seg[1]).toLowerCase();
  } catch (e) {}
  return null;
}

function status(msg, err) {
  const s = $("#status");
  s.textContent = msg;
  s.className = err ? "err" : "";
}

function save(patch) {
  Object.assign(cfg, patch);
  chrome.storage.local.set(patch);
}

function render() {
  document.querySelectorAll("input[name=thumbMode]").forEach(r => r.checked = r.value === cfg.thumbMode);
  document.querySelectorAll("input[name=titleFormat]").forEach(r => r.checked = r.value === cfg.titleFormat);

  const ul = $("#list");
  ul.textContent = "";
  if (!cfg.whitelist.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No channels yet";
    ul.appendChild(li);
  }
  cfg.whitelist.forEach((e, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = e.name || e.key;
    if (e.name && e.key) {
      const sm = document.createElement("small");
      sm.textContent = e.key;
      span.appendChild(sm);
    }
    const x = document.createElement("button");
    x.textContent = "\u00d7";
    x.title = "Remove";
    x.onclick = () => { save({ whitelist: cfg.whitelist.filter((_, j) => j !== i) }); render(); };
    li.append(span, x);
    ul.appendChild(li);
  });
}

function addEntry(entry) {
  const exists = cfg.whitelist.some(w =>
    (w.key && entry.key && w.key === entry.key) ||
    (w.name && entry.name && w.name.toLowerCase() === entry.name.toLowerCase()));
  if (exists) { status("Already in the list", true); return; }
  save({ whitelist: [...cfg.whitelist, entry] });
  status("Added: " + (entry.name || entry.key));
  render();
}

document.querySelectorAll("input[name=thumbMode]").forEach(r =>
  r.addEventListener("change", () => save({ thumbMode: r.value })));
document.querySelectorAll("input[name=titleFormat]").forEach(r =>
  r.addEventListener("change", () => save({ titleFormat: r.value })));

function addManual() {
  const v = $("#newCh").value.trim();
  if (!v) return;
  let entry;
  if (/^https?:\/\//i.test(v)) {
    const key = keyFromHref(v);
    if (!key) { status("Could not read a channel from that URL", true); return; }
    entry = { name: "", key };
  } else if (v.startsWith("@")) {
    entry = { name: "", key: v.toLowerCase() };
  } else {
    entry = { name: v, key: "" };
  }
  addEntry(entry);
  $("#newCh").value = "";
}
$("#addBtn").onclick = addManual;
$("#newCh").addEventListener("keydown", e => { if (e.key === "Enter") addManual(); });

$("#addCurrent").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  chrome.tabs.sendMessage(tab.id, { type: "cbr-get-channel" }, res => {
    if (chrome.runtime.lastError || !res) {
      status("Open a YouTube channel page or video first", true);
      return;
    }
    addEntry({ name: res.name || "", key: res.key || "" });
  });
};

chrome.storage.local.get(DEFAULTS, v => { cfg = { ...DEFAULTS, ...v }; render(); });
