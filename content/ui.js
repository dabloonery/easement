// Everything the extension draws on a code page: the small buttons next to section headings and
// tables, and the pins drawer. All of it lives in shadow roots so the site's CSS can't reach in
// and ours can't leak out.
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
    ].join("\n");
    (document.head || document.documentElement).append(style);
  }

  async function shadowHost(tag, className, theme) {
    injectFonts();
    const host = document.createElement(tag);
    host.className = `mcw-host ${className}`;
    host.dataset.theme = theme;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [await loadCss()];
    return { host, shadow };
  }

  // ---- Clipboard and files ---------------------------------------------------------
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for pages where the async clipboard is blocked.
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }
  function download(filename, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.style.display = "none";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  MCW.copyText = copyText;
  MCW.download = download;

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
    // Go back to the current label (it may have changed meanwhile, say from Pin to Unpin in another tab).
    btn._mcwT = setTimeout(() => {
      label.textContent = btn.dataset.label || old;
      btn.classList.remove("is-failed");
      btn._mcwT = null;
    }, failed ? 5000 : 1600);
  }
  MCW.flash = flash;
  function btn(doc, { icon, label, title, onclick, cls = "" }) {
    return el(doc, "button", { type: "button", class: `mcw-mini ${cls}`, title: title || label, onclick },
      el(doc, "span", { html: ICONS[icon] }), el(doc, "span", { class: "lbl", text: label }));
  }

  const COPY_FAILED = "Couldn't copy. Click the page once and try again.";
  function copyFailed(button, announce) {
    flash(button, "Couldn't copy", true);
    announce?.(COPY_FAILED, { failed: true });
  }
  MCW.COPY_FAILED = COPY_FAILED;

  // ---- Inline controls on the page ----------------------------------------------------
  // ctx = { isPinned(key), togglePin(section), cite(section, button), announce(text) }
  async function sectionBar(section, ctx) {
    const { host, shadow } = await shadowHost("span", "mcw-bar-host", "light");
    const doc = document;
    const pinBtn = btn(doc, { icon: "pin", label: "Pin", onclick: async () => {
      const pinned = await ctx.togglePin(section);
      if (pinned == null) flash(pinBtn, "Couldn't pin", true);
      else flash(pinBtn, pinned ? "Pinned" : "Unpinned");
    } });
    const citeBtn = btn(doc, { icon: "cite", label: "Cite", title: "Copy a citation for this section (includes any text you've selected in it)",
      onclick: async () => { if (await ctx.cite(section)) flash(citeBtn, "Copied"); else flash(citeBtn, "Couldn't copy", true); } });
    shadow.append(el(doc, "span", { class: "mcw-bar", role: "group", "aria-label": `Easement: ${section.number || section.heading}` }, pinBtn, citeBtn));
    host.mcwUpdate = () => {
      const on = ctx.isPinned(section.key);
      pinBtn.setAttribute("aria-pressed", String(on));
      pinBtn.querySelector("span").innerHTML = on ? ICONS.unpin : ICONS.pin;
      if (!pinBtn._mcwT) pinBtn.querySelector(".lbl").textContent = on ? "Unpin" : "Pin";
      pinBtn.dataset.label = on ? "Unpin" : "Pin";
      pinBtn.title = on ? "Remove this section from your pins" : "Keep this section in your pins";
    };
    host.mcwUpdate();
    return host;
  }

  // ctx = { context(), section, announce(text) }
  async function tableBar(table, section, ctx) {
    const { host, shadow } = await shadowHost("div", "mcw-table-host", "light");
    const doc = document;
    const read = () => MCW.readTable(table);
    const name = () => {
      const c = ctx.context();
      const idx = [...(section?.contentEl || document).querySelectorAll("table")].indexOf(table) + 1;
      return MCW.safeFilename(c.jurisdiction, section?.number || "", idx > 0 ? `table-${idx}` : "table");
    };
    const excel = btn(doc, { icon: "table", label: "Copy for Excel", title: "Copy as cells you can paste into Excel, Sheets or Numbers",
      onclick: async () => { if (await copyText(MCW.tableToTSV(read()))) { flash(excel, "Copied"); ctx.announce("Table copied. Paste it into a spreadsheet."); } else copyFailed(excel, ctx.announce); } });
    const md = btn(doc, { icon: "copy", label: "Markdown", title: "Copy as a Markdown table",
      onclick: async () => { if (await copyText(MCW.tableToMarkdown(read()))) { flash(md, "Copied"); ctx.announce("Table copied as Markdown."); } else copyFailed(md, ctx.announce); } });
    const csv = btn(doc, { icon: "export", label: "CSV", title: "Download as a CSV file",
      onclick: () => { download(`${name()}.csv`, "﻿" + MCW.tableToCSV(read()), "text/csv;charset=utf-8"); flash(csv, "Saved"); } });
    shadow.append(el(doc, "div", { class: "mcw-bar mcw-bar--table", role: "group", "aria-label": "Easement: table" }, excel, md, csv));
    return host;
  }

  // ---- The drawer ------------------------------------------------------------------------
  // api = { state, setSettings(patch), unpin(id), clearPins(), cite(pin), copyPinText(pin) }
  async function createDrawer(api) {
    injectFonts();
    const { host, shadow } = await shadowHost("div", "mcw-drawer-host", api.state.settings.theme);
    const doc = document;
    const $ = (s) => shadow.querySelector(s);

    const live = el(doc, "div", { class: "mcw-live", role: "status", "aria-live": "polite" });
    // Failures are also shown on screen, near the tab or at the foot of the drawer, until dismissed
    // or replaced. The live region already reads them out, so the visible copy is aria-hidden.
    const noticeText = el(doc, "span", {});
    const notice = el(doc, "div", { class: "mcw-notice", hidden: true, "aria-hidden": "true" },
      el(doc, "span", { class: "db-led db-led--error" }), noticeText,
      el(doc, "button", { type: "button", class: "mcw-notice-close", tabindex: "-1", title: "Dismiss", html: ICONS.close, onclick: () => { notice.hidden = true; } }));
    const announce = (text, { failed = false } = {}) => {
      live.textContent = "";
      setTimeout(() => { live.textContent = text; }, 30);
      clearTimeout(live._t);
      live._t = setTimeout(() => { live.textContent = ""; }, 4000);
      clearTimeout(notice._t);
      if (failed) {
        noticeText.textContent = text;
        notice.hidden = false;
        notice._t = setTimeout(() => { notice.hidden = true; }, 10000);
      } else notice.hidden = true;
    };

    // Collapsed tab on the right edge.
    const tabCount = el(doc, "span", { class: "mcw-tab-count" });
    const tab = el(doc, "button", { type: "button", class: "mcw-tab", onclick: () => setOpen(true) },
      el(doc, "span", { class: "mcw-tab-mark", text: "§" }), tabCount);

    // Header.
    const count = el(doc, "span", { class: "db-meta" });
    const compareBtn = el(doc, "button", { type: "button", class: "db-btn", disabled: true, onclick: () => openCompare() },
      el(doc, "span", { html: ICONS.compare }), "Compare");
    const iconBtn = (icon, label, onclick) => el(doc, "button", { type: "button", class: "db-btn db-btn--icon", "aria-label": label, title: label, onclick, html: ICONS[icon] });
    const header = el(doc, "header", { class: "db-topbar" },
      el(doc, "div", { class: "db-brand" }, el(doc, "span", { html: MCW.markSvg(18) }), el(doc, "h2", { class: "mcw-title", text: "Pins", tabindex: "-1" }), count),
      el(doc, "nav", { class: "db-actions", "aria-label": "Pins actions" },
        compareBtn,
        iconBtn("export", "Export pins as Markdown", () => api.exportPins()),
        iconBtn("info", "About", () => openDialog(aboutDlg)),
        iconBtn("gear", "Settings", () => openSettings()),
        iconBtn("close", "Close pins", () => setOpen(false))));

    // Intro, shown once, inline.
    const intro = el(doc, "section", { class: "db-panel db-intro", "aria-labelledby": "mcw-intro-title" },
      el(doc, "h3", { class: "mcw-intro-title", id: "mcw-intro-title", text: "Three things to know" }),
      el(doc, "ol", {},
        el(doc, "li", { text: "Press Pin next to any section heading to keep it here, from any city or code." }),
        el(doc, "li", { text: "Cite copies a citation. Select text first to quote it. Table buttons copy straight into Excel." }),
        el(doc, "li", { text: "Tick two pins and press Compare to read them side by side." })),
      el(doc, "footer", {}, el(doc, "button", { type: "button", class: "db-btn db-btn--primary", text: "Got it",
        onclick: () => { api.setSettings({ introDone: true }); focusInDrawer(); } })));

    const filter = el(doc, "input", { class: "db-input", type: "search", placeholder: "Filter pins", "aria-label": "Filter pins by number, heading or text" });
    filter.addEventListener("input", () => render());
    const list = el(doc, "div", { class: "mcw-list", role: "list", "aria-label": "Pinned sections" });
    const empty = el(doc, "div", { class: "db-empty" },
      el(doc, "span", { class: "db-label", "aria-hidden": "true", text: "Empty" }),
      el(doc, "strong", { text: "Nothing pinned yet." }),
      el(doc, "span", { text: "Press Pin next to a section heading on this page to start." }));
    const noMatch = el(doc, "p", { class: "db-soft mcw-nomatch", text: "No pins match that filter." });

    const handle = el(doc, "div", { class: "mcw-resize", role: "separator", tabindex: "0", "aria-orientation": "vertical",
      "aria-label": "Resize pins drawer", "aria-valuemin": "320", "aria-valuemax": "1200" });
    const drawer = el(doc, "aside", { class: "mcw-drawer", "aria-label": "Pins" },
      handle, header, el(doc, "div", { class: "mcw-scroll" }, intro, el(doc, "div", { class: "mcw-filter" }, filter), list, empty, noMatch));

    // Dialogs.
    const dialog = (id, title, wide) => {
      const body = el(doc, "div", { class: "mcw-dialog-body" });
      const d = el(doc, "dialog", { class: `db-dialog${wide ? " mcw-wide" : ""}`, "aria-labelledby": `${id}-title` },
        el(doc, "div", { class: "db-dialog-head" },
          el(doc, "h2", { id: `${id}-title`, text: title }),
          el(doc, "button", { type: "button", class: "db-btn db-btn--icon", "aria-label": `Close ${title}`, html: ICONS.close, onclick: () => d.close() })),
        body);
      d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
      d.addEventListener("close", () => { restoreFocus(d._opener, d._openerKey); d._opener = null; d._openerKey = null; });
      d.body = body;
      return d;
    };
    const settingsDlg = dialog("mcw-settings", "Settings");
    const aboutDlg = dialog("mcw-about", "About");
    aboutDlg.body.append(MCW.buildAbout(doc));
    const compareDlg = dialog("mcw-compare", "Compare", true);
    function openDialog(d) {
      d._opener = shadow.activeElement;
      d._openerKey = focusKey(d._opener);
      d.showModal();
    }
    function openSettings() {
      settingsDlg.body.replaceChildren(MCW.buildSettings(doc, {
        settings: { ...api.state.settings },
        pinCount: () => api.state.pins.length,
        save: (patch) => api.setSettings(patch),
        exportPins: () => api.exportPins(),
        clearPins: () => api.clearPins(),
        showIntro: () => { api.setSettings({ introDone: false }); settingsDlg.close(); },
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
      if (save && api.state.settings.drawerOpen !== open) api.setSettings({ drawerOpen: open });
      if (focus) { if (open) focusInDrawer(); else tab.focus({ preventScroll: true }); }
    }

    // ---- Keeping keyboard focus in place ----
    // The first useful thing in the drawer: the intro's button, the filter (shown from two pins),
    // the first card, or the title.
    const title = header.querySelector(".mcw-title");
    function focusInDrawer() {
      const visible = (e) => e && !e.closest("[hidden]");
      const gotIt = intro.querySelector("button");
      const target = [gotIt, filter, list.querySelector(".mcw-pick input")].find(visible) || title;
      target.focus({ preventScroll: true });
    }
    // Cards are rebuilt on every change, so focus inside a card is remembered as card id + control.
    function focusKey(node) {
      const cardEl = node?.closest?.(".mcw-card");
      const ctl = node?.closest?.("[data-ctl]")?.dataset.ctl;
      return cardEl && ctl ? { id: cardEl.dataset.id, ctl } : null;
    }
    function findByKey(key) {
      if (!key) return null;
      const cardEl = [...list.querySelectorAll(".mcw-card")].find((c) => c.dataset.id === key.id);
      return cardEl?.querySelector(`[data-ctl="${key.ctl}"]`) || null;
    }
    function restoreFocus(node, key) {
      const target = node?.isConnected ? node : findByKey(key);
      if (target) target.focus({ preventScroll: true });
      else if (open) focusInDrawer();
      else tab.focus({ preventScroll: true });
    }
    // Set when a pin is removed from its card: where focus goes once the card is gone.
    let afterRemove = null;
    const clampWidth = (w) => Math.round(Math.max(320, Math.min(w, Math.min(1200, innerWidth * 0.85))));
    function setWidth(w, save) {
      const width = clampWidth(w);
      drawer.style.width = `${width}px`;
      handle.setAttribute("aria-valuenow", String(width));
      if (save) api.setSettings({ drawerWidth: width });
    }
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
      if (e.key === "Escape" && !shadow.querySelector("dialog[open]")) setOpen(false);
    });

    // ---- Cards ----
    const picked = new Set();
    function card(pin) {
      const box = el(doc, "input", { type: "checkbox", "aria-label": `Select ${pin.number || pin.heading} to compare`, dataset: { ctl: "pick" } });
      box.checked = picked.has(pin.id);
      box.addEventListener("change", () => {
        if (box.checked) {
          picked.add(pin.id);
          // Keep the two most recent picks.
          while (picked.size > 2) picked.delete(picked.values().next().value);
        } else picked.delete(pin.id);
        syncPicks(); // update in place so keyboard focus stays on the checkbox
      });
      const citeB = btn(doc, { icon: "cite", label: "Cite", title: "Copy a citation", onclick: async () => { if (await api.cite(pin)) flash(citeB, "Copied"); else flash(citeB, "Couldn't copy", true); } });
      const textB = btn(doc, { icon: "copy", label: "Text", title: "Copy the section's text", onclick: async () => { if (await copyText(pin.text || "")) flash(textB, "Copied"); else copyFailed(textB, announce); } });
      citeB.dataset.ctl = "cite";
      textB.dataset.ctl = "text";
      const openA = el(doc, "a", { class: "mcw-mini", href: MCW.safeUrl(pin.url) || null, target: "_blank", rel: "noopener", title: "Open on the code site (new tab)", dataset: { ctl: "open" } },
        el(doc, "span", { html: ICONS.open }), el(doc, "span", { class: "lbl", text: "Open" }));
      const remove = el(doc, "button", { type: "button", class: "mcw-mini mcw-mini--icon", "aria-label": `Remove ${pin.number || pin.heading}`, title: "Remove pin",
        dataset: { ctl: "remove" }, html: ICONS.trash, onclick: async (e) => {
          // Focus moves to the next card (or the one before) once this one is gone.
          const cardEl = e.currentTarget.closest(".mcw-card");
          const next = cardEl.nextElementSibling || cardEl.previousElementSibling;
          afterRemove = { gone: pin.id, key: next ? { id: next.dataset.id, ctl: "pick" } : null };
          picked.delete(pin.id);
          if (await api.unpin(pin.id)) announce(`Removed ${pin.number || "pin"}.`);
          else afterRemove = null;
        } });

      const body = el(doc, "div", { class: "mcw-body" });
      const details = el(doc, "details", {}, el(doc, "summary", { dataset: { ctl: "read" } }, el(doc, "span", { html: ICONS.chevron }), "Read"), body);
      details.addEventListener("toggle", () => {
        if (!details.open || body.childNodes.length) return;
        if (pin.html) body.append(MCW.safeFragment(pin.html, doc));
        else for (const para of String(pin.text || "").split(/\n{2,}/)) body.append(el(doc, "p", { text: para }));
        for (const t of body.querySelectorAll("table")) if (!t.parentElement.closest("table")) t.before(miniTableBar(t, pin));
      });

      const meta = [pin.codeTitle, pin.version && `Version ${pin.version}`].filter(Boolean).join(" · ");
      return el(doc, "article", { class: `mcw-card${picked.has(pin.id) ? " is-picked" : ""}`, role: "listitem", dataset: { id: pin.id } },
        el(doc, "div", { class: "mcw-card-head" },
          el(doc, "label", { class: "mcw-pick" }, box),
          el(doc, "div", { class: "mcw-card-titles" },
            el(doc, "div", { class: "mcw-card-line" },
              el(doc, "span", { class: "mcw-juris", text: pin.jurisdiction || "Unknown place" }),
              el(doc, "span", { class: "mcw-num", text: pin.number || "" })),
            el(doc, "p", { class: "mcw-heading", text: pin.heading || "" }),
            meta && el(doc, "p", { class: "db-meta", text: meta }))),
        el(doc, "div", { class: "mcw-card-actions" }, citeB, textB, openA, remove),
        details);
    }
    function miniTableBar(table, pin) {
      const read = () => MCW.readTable(table);
      const excel = btn(doc, { icon: "table", label: "Copy for Excel", onclick: async () => { if (await copyText(MCW.tableToTSV(read()))) flash(excel, "Copied"); else copyFailed(excel, announce); } });
      const md = btn(doc, { icon: "copy", label: "Markdown", onclick: async () => { if (await copyText(MCW.tableToMarkdown(read()))) flash(md, "Copied"); else copyFailed(md, announce); } });
      const csv = btn(doc, { icon: "export", label: "CSV", onclick: () => {
        download(`${MCW.safeFilename(pin.jurisdiction, pin.number, "table")}.csv`, "﻿" + MCW.tableToCSV(read()), "text/csv;charset=utf-8");
        flash(csv, "Saved");
      } });
      return el(doc, "div", { class: "mcw-bar mcw-bar--table" }, excel, md, csv);
    }

    function syncPicks() {
      for (const c of list.querySelectorAll(".mcw-card")) {
        const on = picked.has(c.dataset.id);
        c.classList.toggle("is-picked", on);
        c.querySelector(".mcw-pick input").checked = on;
      }
      compareBtn.disabled = picked.size !== 2;
      compareBtn.title = picked.size === 2 ? "Read the two ticked pins side by side" : "Tick two pins to compare them";
    }

    function render() {
      const { pins, settings } = api.state;
      host.dataset.theme = settings.theme;
      intro.hidden = !!settings.introDone;
      for (const id of [...picked]) if (!pins.some((p) => p.id === id)) picked.delete(id);
      const q = MCW.clean(filter.value).toLowerCase();
      const shown = [...pins].reverse().filter((p) => !q || `${p.jurisdiction} ${p.number} ${p.heading} ${p.codeTitle}`.toLowerCase().includes(q)
        || String(p.text || "").toLowerCase().includes(q));
      // Keep open cards open, and keyboard focus where it was, across re-renders.
      const openIds = new Set([...list.querySelectorAll("details[open]")].map((d) => d.closest(".mcw-card").dataset.id));
      const active = shadow.activeElement;
      const hadFocus = !!active && list.contains(active);
      const key = hadFocus ? focusKey(active) : null;
      list.replaceChildren(...shown.map(card));
      for (const d of list.querySelectorAll(".mcw-card")) if (openIds.has(d.dataset.id)) d.querySelector("details").open = true;
      const removed = afterRemove && !pins.some((p) => p.id === afterRemove.gone) ? afterRemove : null;
      if (removed) afterRemove = null;
      empty.hidden = pins.length > 0;
      noMatch.hidden = pins.length === 0 || shown.length > 0;
      filter.parentElement.hidden = pins.length < 2;
      count.textContent = pins.length ? `${pins.length} pinned` : "";
      tabCount.textContent = pins.length ? String(pins.length) : "";
      tab.setAttribute("aria-label", `Open pins${pins.length ? `, ${pins.length} pinned` : ""}`);
      tab.title = `Open pins (Alt+Shift+P)`;
      syncPicks();
      if (removed && open) {
        const target = findByKey(removed.key);
        if (target) target.focus({ preventScroll: true });
        else focusInDrawer();
      } else if (hadFocus && !active.isConnected) restoreFocus(null, key);
    }

    // ---- Compare ----
    function openCompare() {
      const [a, b] = [...picked].map((id) => api.state.pins.find((p) => p.id === id)).filter(Boolean);
      if (!a || !b) return;
      const showDiff = el(doc, "input", { type: "checkbox" });
      const note = el(doc, "p", { class: "db-meta", "aria-live": "polite" });
      const colA = el(doc, "div", { class: "mcw-col-body" });
      const colB = el(doc, "div", { class: "mcw-col-body" });
      const col = (pin, body) => el(doc, "section", { class: "mcw-col" },
        el(doc, "header", {},
          el(doc, "span", { class: "mcw-juris", text: pin.jurisdiction }),
          el(doc, "span", { class: "mcw-num", text: pin.number }),
          el(doc, "p", { class: "mcw-heading", text: pin.heading })),
        body);
      let runs;
      const draw = () => {
        colA.replaceChildren();
        colB.replaceChildren();
        if (!showDiff.checked) {
          for (const [pin, body] of [[a, colA], [b, colB]]) {
            if (pin.html) body.append(MCW.safeFragment(pin.html, doc));
            else body.append(el(doc, "p", { class: "mcw-pre", text: pin.text || "" }));
          }
          note.textContent = "";
          return;
        }
        if (runs === undefined) runs = MCW.diffWords(a.text || "", b.text || "");
        if (!runs) {
          note.textContent = "These two sections are too different to mark word by word. Showing them side by side.";
          colA.append(el(doc, "p", { class: "mcw-pre", text: a.text || "" }));
          colB.append(el(doc, "p", { class: "mcw-pre", text: b.text || "" }));
          return;
        }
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
      };
      showDiff.addEventListener("change", draw);
      compareDlg.body.replaceChildren(
        el(doc, "div", { class: "mcw-compare-bar" },
          el(doc, "label", { class: "db-check" }, showDiff, " Mark the differences"), note),
        el(doc, "div", { class: "mcw-cols" }, col(a, colA), col(b, colB)));
      draw();
      openDialog(compareDlg);
    }

    setWidth(api.state.settings.drawerWidth || 420, false);
    setOpen(!!api.state.settings.drawerOpen, { save: false, focus: false });
    render();

    return {
      render,
      announce,
      toggle: () => setOpen(!open),
      isOpen: () => open,
    };
  }

  Object.assign(MCW, { sectionBar, tableBar, createDrawer });
})(globalThis);
