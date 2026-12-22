(() => {
  const DEFAULTS = { thumbMode: "lock", titleFormat: "lowercase", whitelist: [] };
  let cfg = { ...DEFAULTS };
  let ready = false;

  const CARD_SEL = [
    "ytd-rich-item-renderer", "ytd-video-renderer", "ytd-compact-video-renderer",
    "ytd-grid-video-renderer", "ytd-playlist-video-renderer", "ytd-playlist-panel-video-renderer",
    "yt-lockup-view-model", "ytm-shorts-lockup-view-model", "ytm-shorts-lockup-view-model-v2"
  ].join(",");

  const THUMB_SEL = [
    "ytd-thumbnail", ".yt-lockup-view-model__content-image", "yt-thumbnail-view-model",
    "[class*='shortsLockupViewModelHostThumbnail']"
  ].join(",");

  const TITLE_SEL = [
    "#video-title", ".yt-lockup-metadata-view-model__title",
    "[class*='shortsLockupViewModelHostMetadataTitle']"
  ].join(",");

  const CHANNEL_LINK_SEL = 'a[href^="/@"],a[href^="/channel/"],a[href^="/c/"],a[href^="/user/"]';

  document.documentElement.classList.add("cbr-pending");
  setTimeout(() => document.documentElement.classList.remove("cbr-pending"), 2000);

  /* ---------- helpers ---------- */
  function keyFromHref(href) {
    try {
      const u = new URL(href, location.origin);
      const seg = decodeURIComponent(u.pathname).split("/").filter(Boolean);
      if (!seg.length) return null;
      if (seg[0].startsWith("@")) return seg[0].toLowerCase();
      if (["channel", "c", "user"].includes(seg[0]) && seg[1]) return (seg[0] + "/" + seg[1]).toLowerCase();
    } catch (e) {}
    return null;
  }

  function cardChannel(card) {
    let key = null, name = "";
    for (const a of card.querySelectorAll(CHANNEL_LINK_SEL)) {
      key = key || keyFromHref(a.getAttribute("href"));
      const t = a.textContent.trim();
      if (!name && t) name = t;
    }
    if (!name) {
      const el = card.querySelector("ytd-channel-name, #channel-name, #byline");
      if (el) name = el.textContent.trim();
    }
    if (!name) {
      const el = card.querySelector("[class*='metadata-text']");
      const t = el ? el.textContent.trim() : "";
      if (t && !/\b(views?|ago|watching|waiting)\b/i.test(t)) name = t;
    }
    // On a channel's own page the cards usually don't show the channel name
    if (!key && !name) key = keyFromHref(location.pathname);
    return { key, name };
  }

  function isWhitelisted(ch) {
    return cfg.whitelist.some(e =>
      (e.key && ch.key && e.key === ch.key) ||
      (e.name && ch.name && e.name.toLowerCase() === ch.name.toLowerCase())
    );
  }

  function fmt(s, mode) {
    const lower = s.toLowerCase();
    if (mode === "lowercase") return lower;
    if (mode === "sentence") {
      return lower
        .replace(/\S/, c => c.toUpperCase())
        .replace(/([.!?]\s+)(\p{L})/gu, (m, p, c) => p + c.toUpperCase())
        .replace(/\bi\b/g, "I");
    }
    if (mode === "words") {
      return lower.replace(/(^|[\s(\[{"\-\u2013\u2014:\/])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
    }
    return s;
  }

  /* ---------- per-card work ---------- */
  const cardOfThumb = new WeakMap();

  function applyThumb(card) {
    const thumb = card.querySelector(THUMB_SEL);
    if (!thumb) return;
    cardOfThumb.set(thumb, card);

    const vidLink = card.querySelector('a[href*="/watch"], a[href*="/shorts/"]');
    const vid = vidLink ? vidLink.getAttribute("href") : "";
    if (thumb.dataset.cbrVid !== vid) {
      thumb.dataset.cbrVid = vid;
      thumb.classList.remove("cbr-revealed");
    }

    const allowed = cfg.thumbMode === "show" || isWhitelisted(cardChannel(card));
    thumb.classList.toggle("cbr-on", !allowed);
    thumb.dataset.cbrMode = cfg.thumbMode;

    if (!allowed && cfg.thumbMode !== "hide" && !thumb.querySelector(":scope > .cbr-ctl")) {
      const ctl = document.createElement("div");
      ctl.className = "cbr-ctl";
      ctl.innerHTML =
        '<button type="button" data-act="peek" title="Peek at this thumbnail">\u{1F441}</button>' +
        '<button type="button" data-act="allow" title="Always show thumbnails for this channel">\u2605</button>';
      thumb.appendChild(ctl);
    }
  }

  function applyTitles(card) {
    const seen = new Set();
    card.querySelectorAll(TITLE_SEL).forEach(box => {
      const el = box.querySelector("span.yt-core-attributed-string") || box;
      if (seen.has(el)) return;
      seen.add(el);
      const cur = el.textContent;
      if (!cur.trim()) return;
      let orig;
      if (el.dataset.cbrDone !== undefined && cur === el.dataset.cbrDone) {
        orig = el.dataset.cbrOrig;
      } else {
        orig = cur;
        el.dataset.cbrOrig = cur;
      }
      const next = cfg.titleFormat === "none" ? orig : fmt(orig, cfg.titleFormat);
      if (cur !== next) el.textContent = next;
      el.dataset.cbrDone = next;
    });
  }

  function processAll() {
    for (const card of document.querySelectorAll(CARD_SEL)) {
      if (card.parentElement && card.parentElement.closest(CARD_SEL)) continue; // outermost only
      applyThumb(card);
      applyTitles(card);
    }
  }

  /* ---------- observer ---------- */
  const obs = new MutationObserver(muts => {
    for (const m of muts) if (m.addedNodes.length) { schedule(); return; }
  });
  const observe = () => obs.observe(document.documentElement, { childList: true, subtree: true });

  let scheduled = false, lastRun = 0;
  function schedule() {
    if (scheduled || !ready) return;
    scheduled = true;
    const wait = Date.now() - lastRun < 40 ? 40 : 0;
    if (wait) setTimeout(run, wait); else queueMicrotask(run);
  }
  function run() {
    scheduled = false;
    lastRun = Date.now();
    obs.disconnect();
    try { processAll(); } finally { observe(); }
    document.documentElement.classList.remove("cbr-pending");
  }

  /* ---------- buttons on locked thumbnails ---------- */
  document.addEventListener("click", e => {
    const btn = e.target.closest && e.target.closest(".cbr-ctl button");
    if (!btn) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    const thumb = btn.closest("[data-cbr-vid]");
    if (!thumb) return;
    if (btn.dataset.act === "peek") {
      thumb.classList.toggle("cbr-revealed");
    } else if (btn.dataset.act === "allow") {
      const card = cardOfThumb.get(thumb);
      if (!card) return;
      const ch = cardChannel(card);
      if (!ch.key && !ch.name) return;
      const exists = cfg.whitelist.some(w =>
        (w.key && ch.key && w.key === ch.key) ||
        (w.name && ch.name && w.name.toLowerCase() === ch.name.toLowerCase()));
      if (!exists) chrome.storage.local.set({ whitelist: [...cfg.whitelist, { name: ch.name || "", key: ch.key || "" }] });
    }
  }, true);

  /* ---------- storage + popup messages ---------- */
  chrome.storage.local.get(DEFAULTS, v => {
    cfg = { ...DEFAULTS, ...v };
    ready = true;
    run();
  });
  chrome.storage.onChanged.addListener(changes => {
    for (const k in changes) cfg[k] = changes[k].newValue;
    schedule();
  });

  function currentChannel() {
    const clean = t => (t || "").replace(/^\(\d+\)\s*/, "").replace(/\s*-\s*YouTube$/, "").trim();
    const pageKey = keyFromHref(location.pathname);
    if (pageKey) {
      const el = document.querySelector("yt-page-header-renderer h1, #channel-header ytd-channel-name #text, ytd-channel-name #text");
      return { key: pageKey, name: clean(el ? el.textContent : document.title) };
    }
    const a = document.querySelector(
      'ytd-watch-metadata ytd-video-owner-renderer a[href^="/@"], #owner a[href^="/@"], ytd-video-owner-renderer a[href^="/channel/"]');
    if (a) {
      const n = document.querySelector("#owner ytd-channel-name a, ytd-video-owner-renderer ytd-channel-name a");
      return { key: keyFromHref(a.getAttribute("href")), name: (n ? n.textContent : a.textContent).trim() };
    }
    return null;
  }
  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (msg && msg.type === "cbr-get-channel") send(currentChannel());
  });

  observe();
})();
