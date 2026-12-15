// Content script entry: finds sections and tables, adds the buttons, and keeps the drawer in sync
// with storage. Only reads the page the person is looking at; never fetches other pages.
(async function () {
  "use strict";
  const MCW = globalThis.MCW;
  if (globalThis.__mcwStarted) return;
  globalThis.__mcwStarted = true;

  const adapter = MCW.adapterFor(location);
  if (!adapter) return;

  // After Easement is updated or reloaded, pages that were already open lose their connection to it
  // and Chrome's own error ("Extension context invalidated") means nothing to people.
  const NO_ANSWER = "Easement was updated. Reload this page to keep pinning.";
  const send = (type, payload) => {
    let sent;
    try { sent = chrome.runtime.sendMessage({ type, payload }); } catch { return Promise.reject(new Error(NO_ANSWER)); }
    return sent.then((r) => {
      if (!r?.ok) throw new Error(r?.error || NO_ANSWER);
      return r.data;
    }, () => { throw new Error(NO_ANSWER); });
  };
  const failed = { failed: true };
  // How to show an error: after an update, the fix is a reload, so the notice offers the button.
  const failure = (e) => ({ failed: true, reload: e?.message === NO_ANSWER });

  const state = await send("getState").catch(() => ({ pins: [], settings: {} }));
  const pinnedIds = () => new Set(state.pins.map((p) => p.id));
  let pinnedSet = pinnedIds();

  // Copies a citation and returns { ok, text }. Choosing a style in the receipt saves it too.
  async function cite(section, quote, style = state.settings.citationStyle, pinpoint = "") {
    const ctx = adapter.context();
    const text = MCW.formatCitation({ ...ctx, ...section }, style, { quote, pinpoint, includeLink: state.settings.includeLink });
    return { ok: await MCW.copyText(text), text };
  }
  async function citePin(pin, style = state.settings.citationStyle) {
    const text = MCW.formatCitation(pin, style, { includeLink: state.settings.includeLink });
    return { ok: await MCW.copyText(text), text };
  }
  function saveStyle(style) {
    if (style === state.settings.citationStyle) return;
    state.settings.citationStyle = style;
    send("settings", { citationStyle: style }).catch(() => {});
  }
  const cleanPins = () => state.pins.map((p) => ({ ...p, html: p.html ? MCW.cleanHtml(p.html) : "" }));

  // Text the person selected inside a given section, if any, and the subsection it sits in.
  function selectionIn(section) {
    const none = { quote: "", pinpoint: "" };
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return none;
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const inside = section.contentEl.contains(node) || section.headingEl.contains(node);
    return inside ? { quote: sel.toString(), pinpoint: MCW.subsectionPinpoint(section.contentEl, range) } : none;
  }

  function buildPin(section) {
    const ctx = adapter.context();
    let html = MCW.safeHtml(section.contentEl, adapter.skip);
    // Very large sections (whole use tables) are kept as text only, so storage doesn't fill up.
    if (html.length > 1_500_000) html = "";
    return {
      id: section.key,
      platform: adapter.id,
      jurisdiction: ctx.jurisdiction,
      codeTitle: ctx.codeTitle,
      version: ctx.version,
      number: section.number,
      heading: section.heading,
      url: section.url,
      text: MCW.readableText(section.contentEl, adapter.skip),
      html,
    };
  }

  const drawer = await MCW.createDrawer({
    state,
    drawerOpen: !!state.drawerOpen,
    setDrawerOpen: (open) => send("drawer", { open }).catch(() => {}),
    setSettings: (patch) => { Object.assign(state.settings, patch); drawer?.render(); return send("settings", patch).catch(() => {}); },
    unpin: (id) => send("unpin", { id }).then(() => true, (e) => { drawer.announce(e.message, failure(e)); return false; }),
    restore: (pin) => send("pin", { ...pin, restore: true }).then(() => true, (e) => { drawer.announce(e.message, failure(e)); return false; }),
    clearPins: () => send("clearPins").catch((e) => drawer.announce(e.message, failure(e))),
    cite: async (pin) => {
      const r = await citePin(pin);
      drawer.announce(r.ok ? "Citation copied." : MCW.COPY_FAILED, r.ok ? {} : failed);
      return r;
    },
    recite: async (pin, style) => {
      const r = await citePin(pin, style);
      if (!r.ok) return null;
      saveStyle(style);
      drawer.announce("Citation copied.");
      return r.text;
    },
    copyPinText: (pin) => MCW.copyRich(MCW.cleanHtml(pin.html || ""), pin.text || ""),
    copyAll: async () => {
      if (!state.pins.length) { drawer.announce("Nothing pinned yet, so there's nothing to copy."); return false; }
      const pins = cleanPins();
      const ok = await MCW.copyRich(MCW.pinsToHtml(pins, state.settings.citationStyle), MCW.pinsToText(pins, state.settings.citationStyle));
      drawer.announce(ok ? `Copied ${pins.length} pins. Paste them into Word or Google Docs.` : MCW.COPY_FAILED, ok ? {} : failed);
      return ok;
    },
    exportPins: () => {
      if (!state.pins.length) { drawer.announce("Nothing pinned yet, so there's nothing to download."); return; }
      const md = MCW.pinsToMarkdown(state.pins, state.settings.citationStyle);
      MCW.download(`pinned-code-sections-${new Date().toISOString().slice(0, 10)}.md`, md, "text/markdown;charset=utf-8");
      drawer.announce(`Downloaded ${state.pins.length} pins as Markdown.`);
    },
    openShortcuts: () => send("openShortcuts").catch((e) => drawer.announce(e.message, failure(e))),
    reload: () => location.reload(),
  });

  // ---- Decorating the page ----------------------------------------------------------------
  const bars = new Set();
  const sectionCtx = {
    isPinned: (key) => pinnedSet.has(key),
    async togglePin(section) {
      try {
        if (pinnedSet.has(section.key)) {
          await send("unpin", { id: section.key });
          drawer.announce(`Unpinned ${section.number || section.heading}.`);
          return false;
        }
        await send("pin", buildPin(section));
        drawer.announce(`Pinned ${section.number || section.heading}. Open your pins to see it.`);
        return true;
      } catch (e) {
        drawer.announce(e.message, failure(e));
        return null;
      }
    },
    style: () => state.settings.citationStyle,
    async cite(section) {
      const { quote, pinpoint } = selectionIn(section);
      const r = await cite(section, quote, undefined, pinpoint);
      drawer.announce(r.ok ? (quote ? "Quote and citation copied." : "Citation copied.") : MCW.COPY_FAILED, r.ok ? {} : failed);
      return { ...r, quote, pinpoint };
    },
    async recite(section, quote, style, pinpoint) {
      const r = await cite(section, quote, style, pinpoint);
      if (!r.ok) return null;
      saveStyle(style);
      drawer.announce(quote ? "Quote and citation copied." : "Citation copied.");
      return r.text;
    },
  };

  let scanning = false;
  async function scan() {
    if (scanning) return;
    scanning = true;
    try {
      for (const section of adapter.sections()) {
        const parent = section.barParent;
        // Sites re-render headings; keep one bar per section and move it if its spot changed.
        const scope = parent?.contains(section.headingEl) ? parent : section.headingEl;
        const existing = scope?.querySelector(".mcw-bar-host");
        if (parent && existing && existing.parentElement !== parent) parent.append(existing);
        if (parent && !existing && !parent.querySelector(":scope > .mcw-bar-host")) {
          const bar = await MCW.sectionBar(section, sectionCtx);
          if (!parent.querySelector(":scope > .mcw-bar-host")) { parent.append(bar); bars.add(bar); }
        }
        for (const table of section.contentEl.querySelectorAll("table")) {
          if (table.parentElement?.closest("table")) continue; // layout tables inside tables
          if (table.rows.length < 2) continue;
          // One-column "tables" are lists; there's nothing to line up in a spreadsheet.
          const cols = Math.max(...[...table.rows].map((r) => [...r.cells].reduce((n, c) => n + (c.colSpan || 1), 0)));
          if (cols < 2) continue;
          const anchor = adapter.tableAnchor(table);
          const prev = anchor.previousElementSibling;
          if (prev && prev.classList.contains("mcw-table-host")) continue;
          const bar = await MCW.tableBar(table, section, { context: () => adapter.context(), announce: drawer.announce });
          const again = anchor.previousElementSibling;
          if (!(again && again.classList.contains("mcw-table-host"))) anchor.before(bar);
        }
      }
    } finally {
      scanning = false;
    }
  }

  function refreshBars() {
    for (const bar of bars) {
      if (!bar.isConnected) bars.delete(bar);
      else bar.mcwUpdate?.();
    }
  }

  // Sites load sections as you scroll and swap them on navigation.
  let timer = null;
  const observer = new MutationObserver((records) => {
    const ours = records.every((r) => [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType === 1 && n.classList?.contains("mcw-host"))
      || (r.target.nodeType === 1 && r.target.closest?.(".mcw-host")));
    if (ours) return;
    clearTimeout(timer);
    timer = setTimeout(scan, 350);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  // ---- Storage changes from any tab ----------------------------------------------------------
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.pins) { state.pins = changes.pins.newValue || []; pinnedSet = pinnedIds(); refreshBars(); }
    if (changes.settings) Object.assign(state.settings, changes.settings.newValue || {});
    if (changes.pins || changes.settings) drawer.render();
  });

  // ---- Messages from the background (shortcut, right-click menu) --------------------------------
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "toggleDrawer") drawer.toggle();
    if (msg?.type === "ping") return false;
    if (msg?.type === "citeSelection") {
      const sel = getSelection();
      const node = sel && sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
      const section = node && adapter.sections().find((s) => s.contentEl.contains(node) || s.headingEl.contains(node));
      if (!section) { drawer.announce("Select text inside a code section, then try again.", failed); return; }
      const quote = sel.toString();
      const pinpoint = MCW.subsectionPinpoint(section.contentEl, sel.getRangeAt(0));
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      cite(section, quote, undefined, pinpoint).then((r) => {
        drawer.announce(r.ok ? "Quote and citation copied." : MCW.COPY_FAILED, r.ok ? {} : failed);
        if (r.ok) MCW.showReceipt({ rect, title: "Copied quote and citation", text: r.text, style: state.settings.citationStyle,
          onStyle: async (style) => { const again = await cite(section, quote, style, pinpoint); if (!again.ok) return null; saveStyle(style); return again.text; } });
      });
    }
  });
})();
