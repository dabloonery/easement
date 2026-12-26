// Everything the extension draws on a code page: the small controls next to section headings and
// tables, the citation receipt, and the pins drawer. All of it lives in closed shadow roots, so the
// site's CSS can't reach in, ours can't leak out, and the site's scripts can't read pins or press buttons.
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});
  const { el, ICONS } = MCW;
  const url = (p) => chrome.runtime.getURL(p);

  // ---- Styles ----------------------------------------------------------------------
  // tokens.css is written for :root; inside a shadow root the same rules go on :host.
  let cssPromise = null;
  function loadCss() {
    if (!cssPromise) {
      cssPromise = Promise.all(["styles/tokens.css", "styles/components.css", "styles/page.css"].map((p) =>
        fetch(url(p)).then((r) => r.text()))).then(([tokens, components, page]) => {
        const hostTokens = tokens
          .replace(/:root\[data-theme="(\w+)"\]/g, ':host([data-theme="$1"])')
          .replace(/:root, :host\(\[data-theme\]\)|:root, :root\[data-theme\]/g, ":host")
          .replace(/:root/g, ":host");
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(`${hostTokens}\n${components}\n${page}`);
        return sheet;
      });
    }
    return cssPromise;
  }

  // Fonts can't be declared inside a shadow root, so they're declared once on the page under
  // names no site uses.
  function injectFonts() {
    if (document.getElementById("mcw-fonts")) return;
    const style = document.createElement("style");
    style.id = "mcw-fonts";
    style.textContent = [
      `@font-face{font-family:"MCW Archivo";src:url("${url("fonts/archivo-var.woff2")}") format("woff2");font-weight:400 800;font-stretch:100% 125%;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Mono";src:url("${url("fonts/ibm-plex-mono-latin-400-normal.woff2")}") format("woff2");font-weight:400;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Mono";src:url("${url("fonts/ibm-plex-mono-latin-500-normal.woff2")}") format("woff2");font-weight:500;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Serif";src:url("${url("fonts/ibm-plex-serif-latin-400-normal.woff2")}") format("woff2");font-weight:400;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Serif";src:url("${url("fonts/ibm-plex-serif-latin-400-italic.woff2")}") format("woff2");font-weight:400;font-style:italic;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Serif";src:url("${url("fonts/ibm-plex-serif-latin-600-normal.woff2")}") format("woff2");font-weight:600;font-display:swap}`,
      `@font-face{font-family:"MCW Plex Serif";src:url("${url("fonts/ibm-plex-serif-latin-700-normal.woff2")}") format("woff2");font-weight:700;font-display:swap}`,
      `@font-face{font-family:"MCW Wordmark";src:url("${url("fonts/easement-wordmark.woff2")}") format("woff2");font-weight:700;font-display:swap}`,
    ].join("\n");
    (document.head || document.documentElement).append(style);
  }

  // Only the person's own clicks and keys count. Runs first, so a made-up event never reaches a control.
  const ACTIONS = ["click", "pointerdown", "keydown", "input", "change"];
  function ignoreScripted(e) {
    if (e.isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  async function shadowHost(tag, className, theme) {
    injectFonts();
    const host = document.createElement(tag);
    host.className = `mcw-host ${className}`;
    host.dataset.theme = theme;
    const shadow = host.attachShadow({ mode: "closed" });
    for (const type of ACTIONS) shadow.addEventListener(type, ignoreScripted, true);
    shadow.adoptedStyleSheets = [await loadCss()];
    return { host, shadow };
  }

  // ---- Clipboard and files ---------------------------------------------------------
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for pages where the async clipboard is blocked: answer the copy event ourselves, so
      // the text never sits in the page, where the site's scripts could read it.
      let copied = false;
      const onCopy = (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        e.clipboardData.setData("text/plain", text);
        copied = true;
      };
      addEventListener("copy", onCopy, true);
      document.execCommand("copy");
      removeEventListener("copy", onCopy, true);
      return copied;
    }
  }
  // Formatted text for Word and Google Docs, with plain text alongside for everything else.
  async function copyRich(html, text) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
      return true;
    } catch {
      return copyText(text);
    }
  }
  // The link is never added to the page, so the site's scripts can't see the file's address.
  function download(filename, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // Saved markup is sanitized again whenever it's used, here before it goes to the clipboard.
  function cleanHtml(html) {
    const box = document.createElement("div");
    box.append(MCW.safeFragment(html || "", document));
    return box.innerHTML;
  }
  Object.assign(MCW, { copyText, copyRich, download, cleanHtml });

  // Button that briefly says what happened, then goes back to its label.
  // With `failed`, the button shows the failure in the danger color for longer, so it can't be missed.
  function flash(btn, text, failed = false) {
    const label = btn.querySelector(".lbl");
    if (!label) return;
    const old = btn.dataset.label || label.textContent;
    btn.dataset.label = old;
    label.textContent = text;
    btn.classList.toggle("is-failed", failed);
    clearTimeout(btn._mcwT);
    // Go back to the current label (it may have changed meanwhile, say from Pin to Pinned in another tab).
    btn._mcwT = setTimeout(() => {
      label.textContent = btn.dataset.label || old;
      btn.classList.remove("is-failed");
      btn._mcwT = null;
    }, failed ? 5000 : 1600);
  }
  MCW.flash = flash;
  function btn(doc, { icon, label, title, onclick, cls = "mcw-mini", ctl, aria }) {
    return el(doc, "button", { type: "button", class: cls, title: title || null, "aria-label": aria || null, onclick, dataset: ctl ? { ctl } : null },
      icon && el(doc, "span", { class: "ico", html: ICONS[icon] }), label != null && el(doc, "span", { class: "lbl", text: label }));
  }

  const COPY_FAILED = "Couldn't copy. Click the page once and try again.";
  function copyFailed(button, announce) {
    flash(button, "Couldn't copy", true);
    announce?.(COPY_FAILED, { failed: true });
  }
  MCW.COPY_FAILED = COPY_FAILED;

  // ---- Citation receipt --------------------------------------------------------------
  // Shows exactly what Cite put on the clipboard, with the style switch right there. It never takes
  // focus; Tab from Cite moves into it. Closes on Escape, a click outside, scrolling, or 6 seconds
  // after the pointer and focus leave it.
  const STYLES = [["plain", "Plain"], ["bluebook", "Bluebook-style"], ["markdown", "Markdown"]];
  let receipt = null;
  async function receiptHost() {
    if (receipt) return receipt;
    const { host, shadow } = await shadowHost("span", "mcw-receipt-host", "light");
    const doc = document;
    const title = el(doc, "span", {});
    const text = el(doc, "p", { class: "mcw-receipt-text" });
    const note = el(doc, "p", { class: "db-meta mcw-receipt-note", hidden: true });
    const styles = el(doc, "div", { class: "mcw-receipt-styles", role: "group", "aria-label": "Citation style" });
    const panel = el(doc, "div", { class: "mcw-receipt", role: "group", "aria-label": "Copied citation", hidden: true },
      el(doc, "div", { class: "mcw-receipt-head" }, el(doc, "span", { class: "db-led db-led--ok" }), title),
      text,
      note,
      el(doc, "div", { class: "mcw-receipt-foot" }, styles, el(doc, "span", { class: "db-meta", text: "Esc to close" })));
    shadow.append(panel);
    const r = { host, panel, title, text, note, styles, timer: null, hold: 0, onStyle: null };
    const close = () => {
      panel.hidden = true;
      clearTimeout(r.timer);
      document.removeEventListener("keydown", r.onKey, true);
      document.removeEventListener("pointerdown", r.onDown, true);
      removeEventListener("scroll", r.onScroll, true);
    };
    const later = () => { clearTimeout(r.timer); if (!r.hold) r.timer = setTimeout(close, 6000); };
    for (const [on, off] of [["pointerenter", "pointerleave"], ["focusin", "focusout"]]) {
      panel.addEventListener(on, () => { r.hold += 1; clearTimeout(r.timer); });
      panel.addEventListener(off, () => { r.hold = Math.max(0, r.hold - 1); later(); });
    }
    r.onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); const inside = shadow.activeElement; close(); if (inside) r.returnTo?.focus(); } };
    r.onDown = (e) => { if (!e.composedPath().includes(host)) close(); };
    r.onScroll = (e) => { if (!e.composedPath().includes(host)) close(); };
    r.close = close;
    r.later = later;
    receipt = r;
    return r;
  }
  // opts = { anchor (element), after (node to insert the receipt after, for tab order), title, text, style,
  //          note(style) -> what the citation leaves out, onStyle(style) -> Promise<text|null> }
  async function showReceipt(opts) {
    const r = await receiptHost();
    r.close();
    r.hold = 0;
    r.returnTo = opts.anchor;
    if (opts.after?.isConnected) opts.after.after(r.host);
    else document.documentElement.append(r.host);
    r.title.textContent = opts.title;
    r.text.textContent = opts.text;
    const showNote = (style) => { r.note.textContent = opts.note?.(style) || ""; r.note.hidden = !r.note.textContent; };
    showNote(opts.style);
    r.styles.replaceChildren(...STYLES.map(([v, label]) => {
      const b = el(document, "button", { type: "button", "aria-pressed": String(v === opts.style), text: label });
      b.addEventListener("click", async () => {
        const next = await opts.onStyle(v);
        if (next == null) { r.title.textContent = "Couldn't copy. Click the page once and try again."; return; }
        r.text.textContent = next;
        showNote(v);
        r.title.textContent = opts.title;
        for (const x of r.styles.children) x.setAttribute("aria-pressed", String(x === b));
      });
      return b;
    }));
    // Below the anchor, or above it near the bottom of the window. Never over the selected text.
    const a = opts.anchor?.getBoundingClientRect?.() || opts.rect || { left: 16, right: 16, top: 16, bottom: 16 };
    const width = Math.min(360, innerWidth - 16);
    r.panel.style.width = `${width}px`;
    r.panel.style.left = `${Math.round(Math.max(8, Math.min(a.left - 24, innerWidth - width - 8)))}px`;
    r.panel.hidden = false;
    const h = r.panel.offsetHeight;
    const below = a.bottom + 8 + h < innerHeight;
    r.panel.style.top = `${Math.round(below ? a.bottom + 8 : Math.max(8, a.top - 8 - h))}px`;
    document.addEventListener("keydown", r.onKey, true);
    document.addEventListener("pointerdown", r.onDown, true);
    addEventListener("scroll", r.onScroll, { capture: true, passive: true });
    r.later();
  }
  MCW.showReceipt = showReceipt;

  // ---- Inline controls on the page ----------------------------------------------------
  // ctx = { isPinned(key), savedPin(key), restore(pin) -> done?, togglePin(section), cite(section) -> {ok, text, quote}, recite(section, quote, style, pinpoint) -> text|null, style() }
  async function sectionBar(section, ctx) {
    const { host, shadow } = await shadowHost("span", "mcw-bar-host", "light");
    const doc = document;
    // One joined chip: a Pin toggle and Cite. Pinned shows state (outline and filled ribbon),
    // it doesn't shout with a filled button.
    const pinBtn = btn(doc, { icon: "ribbon", label: "Pin", cls: "mcw-chip-btn", onclick: async () => {
      const saved = ctx.savedPin(section.key);
      const pinned = await ctx.togglePin(section);
      if (pinned == null) flash(pinBtn, saved ? "Couldn't unpin" : "Couldn't pin", true);
      else if (!pinned && saved) offerUndo(saved);
    } });
    // Unpinning drops the saved copy, which may be older than what the page says now, so Undo sits right
    // here for 8 seconds, and longer while the pointer or focus is on it.
    let removed = null;
    let undoTimer = null;
    const undoBtn = btn(doc, { label: "Undo", cls: "mcw-chip-btn", aria: `Undo: put ${section.number || section.heading} back in your pins`, onclick: async () => {
      if (!removed) return;
      if (await ctx.restore(removed)) { endUndo(); pinBtn.focus({ preventScroll: true }); } else flash(undoBtn, "Couldn't undo", true);
    } });
    undoBtn.hidden = true;
    function endUndo() { clearTimeout(undoTimer); removed = null; undoBtn.hidden = true; }
    function offerUndo(pin) {
      removed = pin;
      undoBtn.hidden = false;
      clearTimeout(undoTimer);
      undoTimer = setTimeout(() => (undoBtn.matches(":hover, :focus") ? offerUndo(pin) : endUndo()), 8000);
    }
    const citeBtn = btn(doc, { icon: "cite", label: "Cite", cls: "mcw-chip-btn", title: "Copy a citation for this section (includes any text you've selected in it)",
      onclick: async () => {
        const r = await ctx.cite(section);
        if (!r.ok) { flash(citeBtn, "Couldn't copy", true); return; }
        flash(citeBtn, "Copied");
        showReceipt({ anchor: citeBtn, after: host, title: r.quote ? "Copied quote and citation" : "Copied citation", text: r.text, style: ctx.style(), note: r.note,
          onStyle: (style) => ctx.recite(section, r.quote, style, r.pinpoint) });
      } });
    const chip = el(doc, "span", { class: "mcw-chip", role: "group", "aria-label": `Easement: ${section.number || section.heading}` }, pinBtn, undoBtn, citeBtn);
    shadow.append(chip);
    host.mcwUpdate = () => {
      const on = ctx.isPinned(section.key);
      if (on) endUndo();
      chip.classList.toggle("is-pinned", on);
      pinBtn.setAttribute("aria-pressed", String(on));
      pinBtn.querySelector(".ico").innerHTML = on ? ICONS.ribbonFilled : ICONS.ribbon;
      if (!pinBtn._mcwT) pinBtn.querySelector(".lbl").textContent = on ? "Pinned" : "Pin";
      pinBtn.dataset.label = on ? "Pinned" : "Pin";
      pinBtn.title = on ? "Remove from your pins" : "Keep this section in your pins";
    };
    host.mcwUpdate();
    return host;
  }

  // One control per table: Copy for Excel, with Markdown and CSV in a one-level menu, and a size
  // readout so people can check the title rows were handled before they paste.
  function tableTools(doc, { read, filename, announce, withSize = true }) {
    const main = btn(doc, { icon: "table", label: "Copy table", cls: "mcw-mini mcw-split-main", title: "Copy the cells, so the columns line up when you paste into a spreadsheet",
      onclick: async () => { if (await copyText(MCW.tableToTSV(read()))) { flash(main, "Copied"); announce?.("Table copied. Paste it into a spreadsheet."); } else copyFailed(main, announce); } });
    const arrow = btn(doc, { icon: "caret", cls: "mcw-mini mcw-split-arrow", aria: "More ways to copy this table" });
    arrow.setAttribute("aria-haspopup", "menu");
    arrow.setAttribute("aria-expanded", "false");
    const item = (icon, label, run) => {
      const b = btn(doc, { icon, label, cls: "mcw-menu-item" });
      b.setAttribute("role", "menuitem");
      b.tabIndex = -1;
      b.addEventListener("click", () => { close(true); run(); });
      return b;
    };
    const menu = el(doc, "div", { class: "mcw-menu", role: "menu", "aria-label": "Copy this table", hidden: true },
      item("copy", "Copy as Markdown", async () => {
        if (await copyText(MCW.tableToMarkdown(read()))) { flash(main, "Copied as Markdown"); announce?.("Table copied as Markdown."); } else copyFailed(main, announce);
      }),
      item("export", "Download CSV", () => {
        download(`${filename()}.csv`, "﻿" + MCW.tableToCSV(read()), "text/csv;charset=utf-8");
        flash(main, "Saved CSV");
        announce?.("Table saved as a CSV file.");
      }));
    const items = () => [...menu.querySelectorAll("[role=menuitem]")];
    // From the document, a closed root only shows as its host; presses inside the same root (the drawer
    // holds several tables) are checked from the root itself.
    const onDown = (e) => { if (!e.composedPath().includes(e.currentTarget === document ? wrap.getRootNode().host : wrap)) close(false); };
    let watched = [];
    function open() {
      menu.hidden = false;
      arrow.setAttribute("aria-expanded", "true");
      items()[0].focus();
      watched = [document, wrap.getRootNode()];
      for (const node of watched) node.addEventListener("pointerdown", onDown, true);
    }
    function close(refocus) {
      menu.hidden = true;
      arrow.setAttribute("aria-expanded", "false");
      for (const node of watched) node.removeEventListener("pointerdown", onDown, true);
      if (refocus) arrow.focus();
    }
    arrow.addEventListener("click", () => (menu.hidden ? open() : close(true)));
    arrow.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
    menu.addEventListener("keydown", (e) => {
      const list = items();
      const i = list.indexOf(e.target);
      const go = (n) => { e.preventDefault(); list[(n + list.length) % list.length].focus(); };
      if (e.key === "ArrowDown") go(i + 1);
      else if (e.key === "ArrowUp") go(i - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(list.length - 1);
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === "Tab") close(false);
    });
    let size = null;
    if (withSize) {
      size = el(doc, "span", { class: "db-meta mcw-size" });
      try { size.textContent = MCW.tableSize(read()); } catch { /* leave it out */ }
    }
    const wrap = el(doc, "div", { class: "mcw-bar mcw-bar--table", role: "group", "aria-label": "Easement: table" },
      el(doc, "span", { class: "mcw-split" }, main, arrow), size, menu);
    return wrap;
  }

  // ctx = { context(), section, announce(text) }
  async function tableBar(table, section, ctx) {
    const { host, shadow } = await shadowHost("div", "mcw-table-host", "light");
    const read = () => MCW.readTable(table);
    const filename = () => {
      const c = ctx.context();
      const idx = [...(section?.contentEl || document).querySelectorAll("table")].indexOf(table) + 1;
      return MCW.safeFilename(c.jurisdiction, section?.number || "", idx > 0 ? `table-${idx}` : "table");
    };
    shadow.append(tableTools(document, { read, filename, announce: ctx.announce }));
    return host;
  }

  // ---- The drawer ------------------------------------------------------------------------
  // api = { state, drawerOpen, setDrawerOpen(open), setSettings(patch), unpin(id), restore(pin),
  //         clearPins(), cite(pin) -> {ok, text}, recite(pin, style) -> text|null, copyPinText(pin),
  //         copyAll(), copyCitations(), exportPins(), backupPins(), restorePins(),
  //         openShortcuts(), reload() }
  async function createDrawer(api) {
    injectFonts();
    const { host, shadow } = await shadowHost("div", "mcw-drawer-host", api.state.settings.theme);
    const doc = document;

    const live = el(doc, "div", { class: "mcw-live", role: "status", "aria-live": "polite" });
    // Failures are also shown on screen until dismissed or replaced. The live region reads them out;
    // the notice is there to see and, after an update, to offer Reload page.
    const noticeText = el(doc, "span", {});
    const reloadBtn = el(doc, "button", { type: "button", class: "db-btn", text: "Reload page", hidden: true, onclick: () => api.reload() });
    const notice = el(doc, "div", { class: "mcw-notice", hidden: true },
      el(doc, "span", { class: "db-led db-led--error" }),
      el(doc, "div", { class: "mcw-notice-body" }, noticeText, reloadBtn),
      el(doc, "button", { type: "button", class: "mcw-notice-close", "aria-label": "Dismiss", title: "Dismiss", html: ICONS.close, onclick: () => { notice.hidden = true; } }));
    const announce = (text, { failed = false, reload = false } = {}) => {
      live.textContent = "";
      setTimeout(() => { live.textContent = text; }, 30);
      clearTimeout(live._t);
      live._t = setTimeout(() => { live.textContent = ""; }, 4000);
      clearTimeout(notice._t);
      if (failed) {
        noticeText.textContent = text;
        reloadBtn.hidden = !reload;
        notice.hidden = false;
        if (!reload) notice._t = setTimeout(() => { notice.hidden = true; }, 10000);
      } else notice.hidden = true;
    };

    // Collapsed tab on the right edge.
    const tabCount = el(doc, "span", { class: "mcw-tab-count" });
    const tab = el(doc, "button", { type: "button", class: "mcw-tab", onclick: () => setOpen(true) },
      el(doc, "span", { class: "mcw-tab-mark", html: MCW.markSvg(20) }), tabCount);

    // Header: Compare, Settings, Close. Export lives in the footer; About at the bottom of Settings.
    const count = el(doc, "span", { class: "db-meta" });
    const compareBtn = el(doc, "button", { type: "button", class: "db-btn", "aria-pressed": "false", onclick: () => setPicking(!picking) },
      el(doc, "span", { html: ICONS.compare }), "Compare");
    const iconBtn = (icon, label, onclick) => el(doc, "button", { type: "button", class: "db-btn db-btn--icon", "aria-label": label, title: label, onclick, html: ICONS[icon] });
    const title = el(doc, "h2", { class: "mcw-title", text: "Pins", tabindex: "-1" });
    const header = el(doc, "header", { class: "db-topbar" },
      el(doc, "div", { class: "db-brand" }, el(doc, "span", { html: MCW.markSvg(20) }), title, count),
      el(doc, "nav", { class: "db-actions", "aria-label": "Pins actions" },
        compareBtn,
        iconBtn("gear", "Settings", () => openSettings()),
        iconBtn("close", "Close pins", () => setOpen(false))));

    // First run and empty list: one panel that shows the controls as they look on the page.
    const sample = (icon, label) => el(doc, "span", { class: "mcw-chip mcw-chip--sample", "aria-hidden": "true" },
      el(doc, "span", { class: "mcw-chip-btn" }, el(doc, "span", { class: "ico", html: ICONS[icon] }), el(doc, "span", { text: label })));
    const empty = el(doc, "section", { class: "mcw-empty", "aria-labelledby": "mcw-empty-title" },
      el(doc, "h3", { id: "mcw-empty-title", text: "Nothing pinned yet." }),
      el(doc, "ul", { class: "mcw-steps" },
        el(doc, "li", {}, sample("ribbon", "Pin"), el(doc, "span", {}, el(doc, "span", { class: "db-sr-only", text: "Pin: " }), "Keeps a section here, from any city or code, until you remove it.")),
        el(doc, "li", {}, sample("cite", "Cite"), el(doc, "span", {}, el(doc, "span", { class: "db-sr-only", text: "Cite: " }), "Copies a citation. Select text first to quote it.")),
        el(doc, "li", {}, sample("table", "Copy table"), el(doc, "span", {}, el(doc, "span", { class: "db-sr-only", text: "Copy table: " }), "Copies a table with the columns lined up."))),
      el(doc, "p", { class: "db-meta" }, "Open or close pins: ", el(doc, "kbd", { text: "Alt" }), " + ", el(doc, "kbd", { text: "Shift" }), " + ", el(doc, "kbd", { text: "P" })));

    // Compare is a mode: checkboxes show only while picking, with a count and the two buttons.
    const pickCount = el(doc, "strong", { text: "0 of 2" });
    const doCompare = el(doc, "button", { type: "button", class: "db-btn", text: "Compare", onclick: () => compareNow() });
    const pickbar = el(doc, "div", { class: "mcw-pickbar", role: "region", "aria-label": "Compare", hidden: true },
      el(doc, "span", { "aria-live": "polite" }, "Pick two sections to compare · ", pickCount),
      el(doc, "span", { class: "mcw-grow" }),
      el(doc, "button", { type: "button", class: "db-btn db-btn--ghost", text: "Cancel", onclick: () => setPicking(false) }),
      doCompare);

    // Find: searches the sections loaded on this page and your pins. Enter goes to the first hit on
    // the page; Escape clears it before it closes the drawer.
    const filter = el(doc, "input", { class: "db-input", type: "search", placeholder: "Find on this page and in your pins", "aria-label": "Find on this page and in your pins" });
    let findTimer = null;
    filter.addEventListener("input", () => { clearTimeout(findTimer); findTimer = setTimeout(render, 120); });
    filter.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        clearTimeout(findTimer);
        render();
        const first = list.querySelector(".mcw-hit");
        if (first) api.find.goTo(first.dataset.key);
        else announce("No matches on this page.");
        e.preventDefault();
      }
      if (e.key === "Escape" && filter.value) { filter.value = ""; render(); e.stopPropagation(); e.preventDefault(); }
    });
    const list = el(doc, "div", { class: "mcw-list" });
    const noMatch = el(doc, "p", { class: "db-soft mcw-nomatch", text: "Nothing on this page or in your pins matches that." });

    const copyAllBtn = el(doc, "button", { type: "button", class: "db-btn db-btn--ghost", onclick: async () => {
      const ok = await api.copyAll();
      flash(copyAllBtn, ok ? "Copied" : "Couldn't copy", !ok);
    } }, el(doc, "span", { html: ICONS.copy }), el(doc, "span", { class: "lbl", text: "Copy all" }));
    const copyCitesBtn = el(doc, "button", { type: "button", class: "db-btn db-btn--ghost", title: "Copy every pin's citation, one per line, in section order", onclick: async () => {
      const ok = await api.copyCitations();
      flash(copyCitesBtn, ok ? "Copied" : "Couldn't copy", !ok);
    } }, el(doc, "span", { html: ICONS.cite }), el(doc, "span", { class: "lbl", text: "Copy citations" }));
    const footer = el(doc, "footer", { class: "mcw-foot" },
      el(doc, "span", { class: "db-meta", text: "Saved in this browser" }),
      el(doc, "span", { class: "mcw-foot-actions" },
        copyCitesBtn,
        copyAllBtn,
        el(doc, "button", { type: "button", class: "db-btn db-btn--ghost db-btn--icon", "aria-label": "Download all as Markdown (.md)", title: "Download all as Markdown (.md)", html: ICONS.export, onclick: () => api.exportPins() })));

    const handle = el(doc, "div", { class: "mcw-resize", role: "separator", tabindex: "0", "aria-orientation": "vertical",
      "aria-label": "Resize pins drawer", "aria-valuemin": "280", "aria-valuemax": "1200" });
    const drawer = el(doc, "aside", { class: "mcw-drawer", "aria-label": "Pins" },
      handle, header,
      el(doc, "div", { class: "mcw-scroll" }, pickbar, el(doc, "div", { class: "mcw-filter" }, filter), list, empty, noMatch),
      footer);

    // Dialogs.
    const dialog = (id, name, wide) => {
      const body = el(doc, "div", { class: "mcw-dialog-body" });
      const extra = el(doc, "span", { class: "mcw-dialog-extra" });
      const d = el(doc, "dialog", { class: `db-dialog${wide ? " mcw-wide" : ""}`, "aria-labelledby": `${id}-title` },
        el(doc, "div", { class: "db-dialog-head" },
          el(doc, "h2", { id: `${id}-title`, text: name }),
          extra,
          el(doc, "button", { type: "button", class: "db-btn db-btn--icon", "aria-label": `Close ${name}`, html: ICONS.close, onclick: () => d.close() })),
        body);
      d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
      d.addEventListener("close", () => { restoreFocus(d._opener, d._openerKey); d._opener = null; d._openerKey = null; });
      d.body = body;
      d.extra = extra;
      return d;
    };
    const settingsDlg = dialog("mcw-settings", "Settings");
    const aboutDlg = dialog("mcw-about", "About");
    aboutDlg.body.append(MCW.buildAbout(doc));
    const compareDlg = dialog("mcw-compare", "Compare", true);
    function openDialog(d, opener = shadow.activeElement, key = focusKey(opener)) {
      d._opener = opener;
      d._openerKey = key;
      d.showModal();
    }
    function openSettings() {
      settingsDlg.body.replaceChildren(MCW.buildSettings(doc, {
        settings: { ...api.state.settings },
        pinCount: () => api.state.pins.length,
        save: (patch) => api.setSettings(patch),
        copyAll: () => api.copyAll(),
        copyCitations: () => api.copyCitations(),
        exportPins: () => api.exportPins(),
        backupPins: () => api.backupPins(),
        restorePins: () => api.restorePins(),
        clearPins: () => api.clearPins(),
        openShortcuts: () => api.openShortcuts(),
        showAbout: () => {
          const opener = settingsDlg._opener;
          const key = settingsDlg._openerKey;
          settingsDlg._opener = null;
          settingsDlg._openerKey = null;
          settingsDlg.close();
          openDialog(aboutDlg, opener, key);
        },
      }));
      openDialog(settingsDlg);
    }

    // The live region sits outside the drawer so messages are read out while it's closed too.
    const rootEl = el(doc, "div", { class: "mcw-root" }, tab, drawer, settingsDlg, aboutDlg, compareDlg, notice, live);
    shadow.append(rootEl);
    document.documentElement.append(host);

    // ---- Open, close, resize ----
    let open = false;
    function setOpen(next, { save = true, focus = true } = {}) {
      open = next;
      rootEl.classList.toggle("is-open", open);
      tab.hidden = open;
      drawer.hidden = !open;
      if (!open && picking) setPicking(false, { focus: false });
      if (save) api.setDrawerOpen(open);
      if (focus) { if (open) focusInDrawer(); else tab.focus({ preventScroll: true }); }
    }

    // ---- Keeping keyboard focus in place ----
    // The first useful thing in the drawer: the Find box.
    function focusInDrawer() {
      const visible = (e) => e && !e.closest("[hidden]");
      const target = [filter, list.querySelector("[data-ctl=toggle]")].find(visible) || title;
      target.focus({ preventScroll: true });
    }
    // Rows are rebuilt on every change, so focus inside a row is remembered as pin id + control.
    function focusKey(node) {
      const rowEl = node?.closest?.(".mcw-row");
      const ctl = node?.closest?.("[data-ctl]")?.dataset.ctl;
      return rowEl && ctl ? { id: rowEl.dataset.id, ctl } : null;
    }
    function findByKey(key) {
      if (!key) return null;
      const rowEl = [...list.querySelectorAll(".mcw-row")].find((c) => c.dataset.id === key.id);
      return rowEl?.querySelector(`[data-ctl="${key.ctl}"]`) || rowEl?.querySelector("[data-ctl=toggle]") || null;
    }
    function restoreFocus(node, key) {
      const target = node?.isConnected ? node : findByKey(key);
      if (target) target.focus({ preventScroll: true });
      else if (open) focusInDrawer();
      else tab.focus({ preventScroll: true });
    }
    let pendingFocus = null; // { id, ctl } to focus after the next render

    const maxWidth = () => (innerWidth < 900 ? innerWidth * 0.5 : Math.min(1200, innerWidth * 0.85));
    const clampWidth = (w) => Math.round(Math.max(280, Math.min(w, maxWidth())));
    let wanted = api.state.settings.drawerWidth || 420;
    function setWidth(w, save) {
      const width = clampWidth(w);
      drawer.style.width = `${width}px`;
      handle.setAttribute("aria-valuenow", String(width));
      if (save) { wanted = width; api.setSettings({ drawerWidth: width }); }
    }
    addEventListener("resize", () => setWidth(wanted, false));
    handle.addEventListener("pointerdown", (e) => {
      handle.setPointerCapture(e.pointerId);
      const move = (ev) => setWidth(innerWidth - ev.clientX, false);
      const up = () => {
        handle.removeEventListener("pointermove", move);
        setWidth(parseInt(drawer.style.width, 10), true);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up, { once: true });
    });
    handle.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 80 : 20;
      const w = parseInt(drawer.style.width, 10);
      if (e.key === "ArrowLeft") { setWidth(w + step, true); e.preventDefault(); }
      if (e.key === "ArrowRight") { setWidth(w - step, true); e.preventDefault(); }
    });
    drawer.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || shadow.querySelector("dialog[open]")) return;
      if (picking) setPicking(false);
      else setOpen(false);
    });

    // ---- Picking two pins to compare ----
    let picking = false;
    let picked = []; // pin ids, in the order they were picked
    const label = (p) => p.number || p.heading || "pin";
    function setPicking(on, { focus = true } = {}) {
      picking = on;
      if (!on) picked = [];
      compareBtn.setAttribute("aria-pressed", String(on));
      render();
      if (on) {
        announce("Pick two sections to compare.");
        if (focus) list.querySelector("[data-ctl=pick]")?.focus({ preventScroll: true });
      } else if (focus) compareBtn.focus({ preventScroll: true });
    }
    function pick(pin, on) {
      if (on && !picked.includes(pin.id)) {
        if (picked.length === 2) {
          const old = api.state.pins.find((p) => p.id === picked[1]);
          picked = [picked[0], pin.id];
          if (old) announce(`Replaced ${label(old)}.`);
        } else picked.push(pin.id);
      } else if (!on) picked = picked.filter((id) => id !== pin.id);
      syncPicks();
    }
    function syncPicks() {
      for (const r of list.querySelectorAll(".mcw-row[data-id]")) {
        const box = r.querySelector("[data-ctl=pick]");
        if (!box) continue;
        const on = picked.includes(r.dataset.id);
        box.checked = on;
        r.classList.toggle("is-picked", on);
      }
      pickCount.textContent = `${picked.length} of 2`;
      doCompare.classList.toggle("db-btn--primary", picked.length === 2);
    }
    function compareNow() {
      if (picked.length < 2) { announce(picked.length ? "Pick one more section." : "Pick two sections first."); return; }
      const pins = picked.map((id) => api.state.pins.find((p) => p.id === id)).filter(Boolean);
      if (pins.length < 2) return;
      // Older pin on the left, so "only on the left" reads predictably.
      pins.sort((a, b) => (Number(a.pinnedAt) || 0) - (Number(b.pinnedAt) || 0));
      openCompare(pins[0], pins[1], doCompare);
    }

    // A pin's saved markup, ready to show. Short table cells (43,560 or C-1) are kept on one line: a
    // number split in two can be misread. The table scrolls sideways when it doesn't fit.
    function savedMarkup(pin) {
      const frag = MCW.safeFragment(pin.html || "", doc);
      for (const cell of frag.querySelectorAll("th, td")) if (MCW.clean(cell.textContent).length <= 12) cell.classList.add("mcw-short");
      return frag;
    }

    // ---- Rows ----
    const openIds = new Set();
    const undos = new Map(); // pin id -> { pin, timer, hold }
    const bodyIds = new Map();
    const bodyId = (id) => { if (!bodyIds.has(id)) bodyIds.set(id, `mcw-row-${bodyIds.size + 1}`); return bodyIds.get(id); };

    function undoRow(u) {
      const pin = u.pin;
      const undoBtn = el(doc, "button", { type: "button", class: "db-btn", text: "Undo", dataset: { ctl: "undo" }, onclick: async () => {
        clearTimeout(u.timer);
        undos.delete(pin.id);
        pendingFocus = { id: pin.id, ctl: "toggle" };
        if (await api.restore(pin)) announce(`Restored ${label(pin)}.`);
        else { pendingFocus = null; render(); }
      } });
      const li = el(doc, "li", { class: "mcw-row mcw-row--undo", dataset: { id: pin.id } },
        el(doc, "span", { text: `Removed ${label(pin)}.` }), undoBtn);
      // The undo window pauses while the pointer or focus is on it.
      const hold = (d) => { u.hold = Math.max(0, u.hold + d); clearTimeout(u.timer); if (!u.hold) startUndo(u); };
      li.addEventListener("pointerenter", () => hold(1));
      li.addEventListener("pointerleave", () => hold(-1));
      li.addEventListener("focusin", () => hold(1));
      li.addEventListener("focusout", () => hold(-1));
      return li;
    }
    function startUndo(u) {
      clearTimeout(u.timer);
      u.timer = setTimeout(() => {
        const hadFocus = !!findByKey({ id: u.pin.id, ctl: "undo" })?.matches(":focus");
        undos.delete(u.pin.id);
        if (hadFocus) pendingFocus = { next: u.pin.id };
        render();
      }, 8000);
    }

    function row(pin, hit) {
      const name = label(pin);
      const expanded = openIds.has(pin.id);
      const id = bodyId(pin.id);
      const toggle = el(doc, "button", { type: "button", class: "mcw-row-toggle", "aria-expanded": String(expanded), "aria-controls": id, dataset: { ctl: "toggle" } },
        el(doc, "span", { class: "mcw-chev", html: ICONS.chevron }),
        el(doc, "span", { class: "mcw-num", text: pin.number || "" }),
        el(doc, "span", { class: "mcw-heading", text: MCW.displayHeading(pin.heading) }));
      const quickCite = el(doc, "button", { type: "button", class: "db-btn db-btn--icon mcw-quick", "aria-label": `Copy citation for ${name}`, title: "Copy a citation", html: ICONS.cite, dataset: { ctl: "quickcite" } });
      quickCite.addEventListener("click", () => citePin(pin, quickCite));

      const body = el(doc, "div", { class: "mcw-row-body", id, hidden: !expanded });
      const fill = () => {
        if (body.childNodes.length) return;
        const text = el(doc, "div", { class: "mcw-body" });
        if (pin.html) text.append(savedMarkup(pin));
        else for (const para of String(pin.text || "").split(/\n{2,}/)) text.append(el(doc, "p", { text: para }));
        for (const t of text.querySelectorAll("table")) if (!t.parentElement.closest("table") && MCW.isGrid(t)) t.before(miniTableBar(t, pin));
        const citeB = btn(doc, { icon: "cite", label: "Cite", ctl: "cite", cls: "mcw-mini" });
        citeB.addEventListener("click", () => citePin(pin, citeB));
        const textB = btn(doc, { icon: "copy", label: "Copy text", ctl: "text", onclick: async () => { if (await api.copyPinText(pin)) flash(textB, "Copied"); else copyFailed(textB, announce); } });
        const href = MCW.safeUrl(pin.url);
        const openA = el(doc, "a", { class: "mcw-mini", href: href || null, target: "_blank", rel: "noopener", dataset: { ctl: "open" } },
          el(doc, "span", { class: "ico", html: ICONS.open }), el(doc, "span", { class: "lbl", text: `Open on ${MCW.siteName(pin)}` }),
          el(doc, "span", { class: "db-sr-only", text: " (opens in a new tab)" }));
        const cmpB = api.state.pins.length > 1 && btn(doc, { icon: "compare", label: "Compare with…", ctl: "comparewith", onclick: () => {
          picked = [pin.id];
          setPicking(true, { focus: false });
          const first = [...list.querySelectorAll("[data-ctl=pick]")].find((b) => !b.checked);
          (first || list.querySelector("[data-ctl=pick]"))?.focus({ preventScroll: true });
        } });
        const removeB = btn(doc, { label: "Remove", ctl: "remove", cls: "mcw-mini mcw-mini--danger", aria: `Remove ${name} from your pins`, onclick: async () => {
          const u = { pin, timer: null, hold: 0 };
          undos.set(pin.id, u);
          picked = picked.filter((x) => x !== pin.id);
          pendingFocus = { id: pin.id, ctl: "undo" };
          if (await api.unpin(pin.id)) { announce(`Removed ${name}. Undo is available for 8 seconds.`); startUndo(u); }
          else { undos.delete(pin.id); pendingFocus = null; render(); }
        } });
        body.append(
          el(doc, "p", { class: "db-meta", text: MCW.versionNote(pin) }),
          text,
          el(doc, "div", { class: "mcw-row-actions" }, citeB, textB, openA, cmpB, removeB));
      };
      if (expanded) fill();
      toggle.addEventListener("click", () => {
        const on = toggle.getAttribute("aria-expanded") !== "true";
        toggle.setAttribute("aria-expanded", String(on));
        if (on) { openIds.add(pin.id); fill(); } else openIds.delete(pin.id);
        body.hidden = !on;
      });

      let pickBox = null;
      if (picking) {
        pickBox = el(doc, "input", { type: "checkbox", "aria-label": `Pick ${name} to compare`, dataset: { ctl: "pick" } });
        pickBox.checked = picked.includes(pin.id);
        pickBox.addEventListener("change", () => pick(pin, pickBox.checked));
      }
      return el(doc, "li", { class: `mcw-row${picked.includes(pin.id) ? " is-picked" : ""}`, dataset: { id: pin.id } },
        el(doc, "div", { class: "mcw-row-head" },
          pickBox && el(doc, "label", { class: "mcw-pick" }, pickBox),
          toggle,
          !picking && quickCite),
        hit && snippet(hit),
        body);
    }

    // ---- Find results on this page ----
    function snippet(hit) {
      const s = hit.snippets[0];
      if (!s) return null;
      return el(doc, "p", { class: "mcw-snippet" }, s.before, el(doc, "mark", { text: s.match }), s.after,
        hit.count > 1 ? el(doc, "span", { class: "mcw-snippet-more", text: ` · ${hit.count} matches` }) : null);
    }
    function hitRow(h) {
      const name = h.number || h.heading || "section";
      const go = el(doc, "button", { type: "button", class: "mcw-row-toggle mcw-hit-go", title: "Go to this section", dataset: { ctl: "go" }, onclick: () => api.find.goTo(h.key) },
        el(doc, "span", { class: "mcw-chev", html: ICONS.chevron }),
        el(doc, "span", { class: "mcw-num", text: h.number || "" }),
        el(doc, "span", { class: "mcw-heading", text: MCW.displayHeading(h.heading) }));
      const pinB = btn(doc, { icon: h.pinned ? "ribbonFilled" : "ribbon", label: h.pinned ? "Pinned" : "Pin", ctl: "pin",
        aria: h.pinned ? `Remove ${name} from your pins` : `Pin ${name}`, onclick: async () => {
          pendingFocus = { id: `hit:${h.key}`, ctl: "pin" };
          // Unpinning here leaves the same Undo row under "In your pins" as Remove does.
          const saved = api.state.pins.find((p) => p.id === h.key);
          const u = saved && { pin: saved, timer: null, hold: 0 };
          if (u) undos.set(saved.id, u);
          if ((await api.find.pin(h.key)) != null) { if (u) startUndo(u); return; }
          if (u) undos.delete(saved.id);
          pendingFocus = null;
          flash(pinB, u ? "Couldn't unpin" : "Couldn't pin", true);
        } });
      pinB.setAttribute("aria-pressed", String(h.pinned));
      const citeB = btn(doc, { icon: "cite", label: "Cite", ctl: "cite", aria: `Copy a citation for ${name}`, onclick: async () => {
        const r = await api.find.cite(h.key);
        if (!r?.ok) { copyFailed(citeB, announce); return; }
        flash(citeB, "Copied");
        showReceipt({ anchor: citeB, after: null, title: "Copied citation", text: r.text, style: api.state.settings.citationStyle, note: r.note,
          onStyle: (style) => api.find.recite(h.key, style) });
      } });
      return el(doc, "li", { class: "mcw-row mcw-hit", dataset: { id: `hit:${h.key}`, key: h.key } },
        el(doc, "div", { class: "mcw-row-head" }, go),
        snippet(h),
        el(doc, "div", { class: "mcw-hit-actions" }, pinB, citeB));
    }
    // Same layout as the pins below: a section label, then a group headed by place and code.
    const findHead = (text, meta) => el(doc, "h3", { class: "mcw-find-head" }, el(doc, "span", { text }), meta && el(doc, "span", { class: "mcw-find-meta", text: meta }));
    function pageHits(hits) {
      const total = hits.reduce((n, h) => n + h.count, 0);
      const ctx = api.find.context();
      const head = el(doc, "div", { class: "mcw-group-head" },
        el(doc, "span", { class: "mcw-group-place", text: ctx.jurisdiction || "This page" }),
        el(doc, "span", { class: "mcw-group-code", text: ctx.codeTitle || "" }),
        el(doc, "span", { class: "mcw-group-count", "aria-label": `${hits.length} sections`, text: String(hits.length) }));
      const note = el(doc, "p", { class: "mcw-find-note db-meta", text: hits.length
        ? "Only sections loaded on this page are searched. Scroll down to load more, or use the site's own search for the whole code."
        : "No matches in the sections loaded on this page. Scroll down to load more, or use the site's own search for the whole code." });
      return [
        findHead("On this page", hits.length ? `${total} ${total === 1 ? "match" : "matches"}` : "No matches"),
        el(doc, "section", { class: "mcw-group mcw-find", "aria-label": "Matches on this page" },
          head, hits.length ? el(doc, "ul", { class: "mcw-rows" }, ...hits.map(hitRow)) : null, note)];
    }

    async function citePin(pin, button) {
      const r = await api.cite(pin);
      if (!r.ok) { copyFailed(button, announce); return; }
      flash(button, "Copied");
      showReceipt({ anchor: button, after: null, title: "Copied citation", text: r.text, style: api.state.settings.citationStyle, note: r.note,
        onStyle: (style) => api.recite(pin, style) });
    }

    function miniTableBar(table, pin) {
      return tableTools(doc, { read: () => MCW.readTable(table), filename: () => MCW.safeFilename(pin.jurisdiction, pin.number, "table"), announce, withSize: false });
    }

    let lastCount = null;
    function render() {
      const { pins, settings } = api.state;
      host.dataset.theme = settings.theme;
      picked = picked.filter((id) => pins.some((p) => p.id === id));
      for (const id of undos.keys()) if (pins.some((p) => p.id === id)) { clearTimeout(undos.get(id).timer); undos.delete(id); }
      const q = MCW.clean(filter.value);
      const re = MCW.findPattern(q);
      const found = new Map(); // pin id -> findInText result, for the snippet under the row
      const match = (p) => {
        if (!re) return true;
        const hit = MCW.findInText(p.text, q, { max: 1 });
        if (hit.count) { found.set(p.id, hit); return true; }
        return MCW.findInText(`${p.jurisdiction} ${p.number} ${p.heading} ${p.codeTitle}`, q).count > 0;
      };
      const shown = [...pins.filter(match), ...[...undos.values()].filter((u) => match(u.pin)).map((u) => ({ ...u.pin, _undo: true }))];
      const hits = re ? api.find.search(q) : [];
      api.find.highlight(re ? q : "");
      const active = shadow.activeElement;
      const hadFocus = !!active && list.contains(active);
      const key = hadFocus ? focusKey(active) : null;
      // Where focus goes if an Undo row runs out while focused: the row after it.
      let nextAfter = null;
      if (pendingFocus?.next) {
        const ids = [...list.querySelectorAll(".mcw-row")].map((r) => r.dataset.id);
        const i = ids.indexOf(pendingFocus.next);
        nextAfter = ids.slice(i + 1).find((x) => x !== pendingFocus.next) || ids.slice(0, i).reverse()[0] || null;
      }

      const pinGroups = MCW.groupPins(shown).map((g) => {
        const gid = `mcw-g-${encodeURIComponent(g.key).replace(/%/g, "")}`.slice(0, 80);
        return el(doc, "section", { class: "mcw-group", "aria-labelledby": gid },
          el(doc, "h3", { class: "mcw-group-head", id: gid },
            el(doc, "span", { class: "mcw-group-place", text: g.jurisdiction || "Unknown place" }),
            el(doc, "span", { class: "mcw-group-code", text: g.codeTitle }),
            el(doc, "span", { class: "mcw-group-count", "aria-label": `${g.pins.filter((p) => !p._undo).length} pinned`, text: String(g.pins.filter((p) => !p._undo).length) })),
          el(doc, "ul", { class: "mcw-rows" }, ...g.pins.map((p) => (p._undo ? undoRow(undos.get(p.id)) : row(p, found.get(p.id))))));
      });
      list.replaceChildren(...[
        ...(re ? pageHits(hits) : []),
        re && pins.length > 0 && shown.length > 0 && findHead("In your pins", `${shown.length} ${shown.length === 1 ? "pin" : "pins"}`),
        ...pinGroups].filter(Boolean));

      const n = pins.length;
      empty.hidden = n > 0 || undos.size > 0 || !!re;
      noMatch.hidden = !re || shown.length > 0 || hits.length > 0;
      compareBtn.hidden = n < 2 && !picking;
      pickbar.hidden = !picking;
      footer.hidden = n === 0;
      count.textContent = n ? `${n} pinned` : "";
      tabCount.textContent = n ? String(n) : "";
      if (lastCount != null && n > lastCount) {
        tab.classList.add("is-bumped");
        clearTimeout(tab._t);
        tab._t = setTimeout(() => tab.classList.remove("is-bumped"), 1200);
      }
      lastCount = n;
      tab.setAttribute("aria-label", `Open pins${n ? `, ${n} pinned` : ""}`);
      tab.title = "Open pins (Alt+Shift+P)";
      if (picking && n < 2) { picking = false; picked = []; compareBtn.setAttribute("aria-pressed", "false"); pickbar.hidden = true; }
      syncPicks();

      const pf = pendingFocus;
      pendingFocus = null;
      if (pf && open) {
        const target = pf.next ? findByKey(nextAfter && { id: nextAfter, ctl: "toggle" }) : findByKey(pf);
        if (target) target.focus({ preventScroll: true });
        else focusInDrawer();
      } else if (hadFocus && !active.isConnected) restoreFocus(null, key);
    }

    // ---- Compare ----
    function tablesOf(pin) {
      const box = el(doc, "div", {});
      box.append(savedMarkup(pin));
      return [...box.querySelectorAll("table")].filter((t) => !t.parentElement.closest("table"));
    }
    function openCompare(first, second, opener) {
      let a = first;
      let b = second;
      const showDiff = el(doc, "input", { type: "checkbox", id: "mcw-diff" });
      const note = el(doc, "p", { class: "db-meta", "aria-live": "polite" });
      const legend = el(doc, "span", { class: "mcw-legend", hidden: true },
        el(doc, "span", {}, el(doc, "del", { class: "mcw-del", text: "struck" }), " only on the left"),
        el(doc, "span", {}, el(doc, "ins", { class: "mcw-ins", text: "underlined" }), " only on the right"));
      const cols = el(doc, "div", { class: "mcw-cols" });
      const col = (pin, side, body) => el(doc, "section", { class: "mcw-col", "aria-label": `${side}: ${label(pin)}` },
        el(doc, "header", {},
          el(doc, "span", { class: "mcw-side", text: side }),
          el(doc, "span", { class: "mcw-num", text: pin.number }),
          el(doc, "span", { class: "db-meta", text: pin.jurisdiction }),
          el(doc, "p", { class: "mcw-heading", text: MCW.displayHeading(pin.heading) }),
          el(doc, "p", { class: "db-meta mcw-version", text: MCW.versionNote(pin) })),
        body);
      const draw = () => {
        const colA = el(doc, "div", { class: "mcw-col-body" });
        const colB = el(doc, "div", { class: "mcw-col-body" });
        legend.hidden = !showDiff.checked;
        note.textContent = "";
        if (!showDiff.checked) {
          for (const [pin, body] of [[a, colA], [b, colB]]) {
            if (pin.html) body.append(savedMarkup(pin));
            else body.append(el(doc, "p", { class: "mcw-pre", text: pin.text || "" }));
          }
        } else {
          // Words are marked in the prose only; tables are shown as they are, below.
          const runs = MCW.diffWords(MCW.proseOnly(a.text), MCW.proseOnly(b.text));
          if (!runs) {
            note.textContent = "These two sections are too different to mark word by word. Showing them side by side.";
            colA.append(el(doc, "p", { class: "mcw-pre", text: MCW.proseOnly(a.text) }));
            colB.append(el(doc, "p", { class: "mcw-pre", text: MCW.proseOnly(b.text) }));
          } else {
            const pa = el(doc, "p", { class: "mcw-pre" });
            const pb = el(doc, "p", { class: "mcw-pre" });
            for (const r of runs) {
              if (r.op === "eq") { pa.append(r.text); pb.append(r.text); }
              else if (r.op === "del") pa.append(el(doc, "del", { class: "mcw-del", text: r.text }));
              else pb.append(el(doc, "ins", { class: "mcw-ins", text: r.text }));
            }
            colA.append(pa);
            colB.append(pb);
            const s = MCW.diffStats(runs);
            note.textContent = `${s.removed} words only on the left, ${s.added} only on the right, ${s.same} the same.`;
          }
          for (const [pin, body] of [[a, colA], [b, colB]]) {
            const tables = tablesOf(pin);
            if (tables.length) body.append(el(doc, "p", { class: "db-meta mcw-tnote", text: "Tables are shown as is, not compared word by word." }), ...tables);
          }
        }
        cols.replaceChildren(col(a, "Left", colA), col(b, "Right", colB));
      };
      showDiff.addEventListener("change", draw);
      const swap = el(doc, "button", { type: "button", class: "db-btn", onclick: () => { [a, b] = [b, a]; draw(); } },
        el(doc, "span", { html: ICONS.swap }), "Swap sides");
      compareDlg.extra.replaceChildren(swap);
      compareDlg.body.replaceChildren(
        el(doc, "div", { class: "mcw-compare-bar" },
          el(doc, "label", { class: "db-check", for: "mcw-diff" }, showDiff, " Mark the differences"), legend, note),
        cols);
      draw();
      openDialog(compareDlg, opener);
    }

    setWidth(wanted, false);
    setOpen(!!api.drawerOpen, { save: false, focus: false });
    render();

    return {
      render,
      announce,
      toggle: () => setOpen(!open),
      isOpen: () => open,
      finding: () => open && !!MCW.findPattern(filter.value),
    };
  }

  Object.assign(MCW, { sectionBar, tableBar, createDrawer });
})(globalThis);
