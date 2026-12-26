// Shared pieces of interface used by both the popup and the in-page drawer:
// icons, the Settings panel and the About panel. Builds DOM with createElement only.
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});

  const S = (d) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  MCW.ICONS = {
    // Settings: Lucide's "settings" gear (ISC, see lib/LICENSE-lucide.txt), at the other icons' line weight.
    gear: S('<g transform="scale(.66667)" stroke-width="2.25"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></g>'),
    info: S('<circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v4M8 4.75v.01"/>'),
    close: S('<path d="M4 4l8 8M12 4l-8 8"/>'),
    // Saving a file: an arrow down into a tray (an up arrow reads as upload or share).
    export: S('<path d="M8 2v8M5 7l3 3 3-3M3 10v3h10v-3"/>'),
    // The pin control on the page: the bookmark ribbon from the mark, outlined, or filled once pinned.
    ribbon: S('<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z"/>'),
    ribbonFilled: S('<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z" fill="currentColor"/>'),
    caret: S('<path d="M4.5 6.5L8 10l3.5-3.5"/>'),
    swap: S('<path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13"/>'),
    pin: S('<path d="M6 2h4M7 2v4L4.5 9h7L9 6V2M8 9v5"/>'),
    unpin: S('<path d="M6 2h4M7 2v4L4.5 9h7L9 6V2M8 9v5M2.5 2.5l11 11"/>'),
    cite: S('<path d="M3 7.5h3.5V12H3V8.5C3 6 4 4.5 6 4M9.5 7.5H13V12H9.5V8.5c0-2.5 1-4 3-4.5"/>'),
    copy: S('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-1A1 1 0 0 0 9.5 1.5h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1"/>'),
    table: S('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 6.5h12M6 6.5V13M10 6.5V13"/>'),
    compare: S('<rect x="1.75" y="2.5" width="5.5" height="11" rx="1"/><rect x="8.75" y="2.5" width="5.5" height="11" rx="1"/>'),
    open: S('<path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/>'),
    trash: S('<path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.7 9h6.6l.7-9"/>'),
    chevron: S('<path d="M6 4l4 4-4 4"/>'),
    back: S('<path d="M10 4L6 8l4 4"/>'),
  };

  // The product mark: a slab serif E with an amber line crossing it, the way an easement crosses a parcel, on a
  // drafting-blue tile (the dabloonery icon family shared with Tirekick and Sieve). Fixed colors, so the mark looks
  // the same in both themes, like the toolbar icon drawn from scripts/mark/mark.svg by scripts/make-icons.py.
  MCW.markSvg = (size = 18) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><rect width="96" height="96" rx="10" fill="#2f5d8a"/><path fill="#fff" d="M15 14H77.4L80 33.4L68 35L65.6 25.5H40V70.5H66L68.4 60.6L81 62.4L78.2 82H15V70.5H24.5V25.5H15Z"/><path fill="#2f5d8a" d="M14 42.6L44 38.6V58.2L14 62.3Z"/><path fill="#ffc04d" d="M15 46.6L80.6 37.8L82.1 49.1L15 58.1Z"/></svg>`;

  function el(doc, tag, props = {}, ...kids) {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v; // only ever our own static icon strings
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.assign(n.dataset, v);
      else n.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  }
  MCW.el = el;

  const EXAMPLE = {
    jurisdiction: "Austin, TX", codeTitle: "Land Development Code", number: "§ 25-2-492",
    heading: "Site Development Regulations", url: "https://library.municode.com/…", version: "2026",
  };

  // Settings panel. `api` = { settings, pinCount, save(patch), copyAll(), copyCitations(), exportPins(),
  // backupPins(), restorePins() -> summary text or null if cancelled, clearPins(), openShortcuts?(), showAbout?() }
  MCW.buildSettings = function (doc, api) {
    const s = api.settings;
    const radios = (name, options, value, onChange) => {
      const group = el(doc, "div", { class: "db-segmented", role: "radiogroup", "aria-labelledby": `mcw-${name}-label` });
      for (const [v, label] of options) {
        const input = el(doc, "input", { type: "radio", name: `mcw-${name}`, value: v });
        input.checked = v === value;
        input.addEventListener("change", () => input.checked && onChange(v));
        group.append(el(doc, "label", {}, input, el(doc, "span", { text: label })));
      }
      return group;
    };
    const preview = el(doc, "p", { class: "mcw-preview" });
    const showPreview = () => { preview.textContent = MCW.formatCitation(EXAMPLE, s.citationStyle, { includeLink: s.includeLink }); };
    showPreview();

    const linkBox = el(doc, "input", { type: "checkbox" });
    linkBox.checked = !!s.includeLink;
    linkBox.addEventListener("change", () => { s.includeLink = linkBox.checked; api.save({ includeLink: s.includeLink }); showPreview(); });

    const clearNote = el(doc, "p", { class: "db-meta", "aria-live": "polite" });
    const none = api.pinCount() === 0;
    let armed = false;
    const clearBtn = el(doc, "button", { class: "db-btn db-btn--danger", type: "button", text: "Clear pins", disabled: none });
    clearBtn.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        const n = api.pinCount();
        clearBtn.textContent = "Press again to clear";
        clearNote.textContent = `This removes all ${n} pinned section${n === 1 ? "" : "s"} from this browser.`;
        setTimeout(() => { if (armed) { armed = false; clearBtn.textContent = "Clear pins"; clearNote.textContent = ""; } }, 4000);
        return;
      }
      armed = false;
      try {
        await api.clearPins();
      } catch {
        clearBtn.textContent = "Clear pins";
        clearNote.textContent = "Couldn't clear your pins. Try again.";
        return;
      }
      clearBtn.textContent = "Clear pins";
      clearBtn.disabled = true;
      clearNote.textContent = "Pins cleared.";
    });
    const copyNote = el(doc, "p", { class: "db-meta", "aria-live": "polite" });
    const copyAll = el(doc, "button", { class: "db-btn", type: "button", text: "Copy all", disabled: none,
      onclick: async () => { copyNote.textContent = (await api.copyAll()) ? "Copied, with headings and tables." : "Couldn't copy. Click once on the page and try again."; } });
    const copyCites = el(doc, "button", { class: "db-btn", type: "button", text: "Copy citations", disabled: none,
      onclick: async () => { copyNote.textContent = (await api.copyCitations()) ? "Copied, one citation per line." : "Couldn't copy. Click once on the page and try again."; } });
    const download = el(doc, "button", { class: "db-btn", type: "button", text: "Download Markdown (.md)", disabled: none, onclick: () => api.exportPins() });

    const backupNote = el(doc, "p", { class: "db-meta", "aria-live": "polite" });
    const backup = el(doc, "button", { class: "db-btn", type: "button", text: "Download backup", disabled: none, onclick: () => api.backupPins() });
    const restore = el(doc, "button", { class: "db-btn", type: "button", text: "Restore a backup", dataset: { ctl: "restore" }, onclick: async () => {
      backupNote.textContent = "";
      try {
        const summary = await api.restorePins();
        if (summary == null) return;
        backupNote.textContent = summary;
        clearNote.textContent = "";
        if (api.pinCount()) for (const b of [copyAll, copyCites, download, backup, clearBtn]) b.disabled = false;
      } catch (e) {
        backupNote.textContent = e.message;
      }
    } });

    return el(doc, "div", { class: "db-body" },
      el(doc, "section", {},
        el(doc, "h3", { id: "mcw-style-label", text: "Citation style" }),
        radios("style", [["plain", "Plain"], ["bluebook", "Bluebook-style"], ["markdown", "Markdown"]], s.citationStyle,
          (v) => { s.citationStyle = v; api.save({ citationStyle: v }); showPreview(); }),
        el(doc, "label", { class: "db-check" }, linkBox, " Add the link to citations"),
        preview,
        el(doc, "p", { class: "db-meta", text: "Bluebook-style follows Rule 12.9.2 and uses the code's version year, or leaves it out when the page doesn't show one. Check it against your office's style before filing." })),
      el(doc, "section", {},
        el(doc, "h3", { id: "mcw-theme-label", text: "Theme" }),
        radios("theme", [["dark", "Dark"], ["light", "Light"], ["system", "Match system"]], s.theme,
          (v) => { s.theme = v; api.save({ theme: v }); })),
      el(doc, "section", {},
        el(doc, "h3", { text: "Your pins" }),
        el(doc, "p", { class: "db-soft", text: none ? "Nothing pinned yet. Pinned sections are saved in this browser only." : "Pinned sections are saved in this browser only. Copy them all into a document, copy just their citations in section order, or download them as one Markdown file." }),
        el(doc, "div", { class: "mcw-btnrow" }, copyAll, copyCites, download),
        copyNote,
        el(doc, "div", { class: "mcw-btnrow" }, clearBtn),
        clearNote),
      el(doc, "section", {},
        el(doc, "h3", { text: "Backup" }),
        el(doc, "p", { class: "db-soft", text: "Removing Easement removes your pins too. A backup is one file you can restore here or on another computer. Restoring adds to your pins and never replaces one." }),
        el(doc, "div", { class: "mcw-btnrow" }, backup, restore),
        backupNote),
      el(doc, "section", {},
        el(doc, "h3", { text: "Shortcuts" }),
        el(doc, "p", { class: "db-soft" }, "Open or close your pins: ", el(doc, "kbd", { text: "Alt" }), " + ", el(doc, "kbd", { text: "Shift" }), " + ", el(doc, "kbd", { text: "P" })),
        api.openShortcuts && el(doc, "button", { class: "db-btn", type: "button", text: "Change the shortcut", onclick: () => api.openShortcuts() }),
        el(doc, "p", { class: "db-soft", text: "Select text in a section, right-click, and choose Copy with citation." })),
      api.showAbout && el(doc, "section", {},
        el(doc, "h3", { text: "About" }),
        el(doc, "p", { class: "db-soft", text: `Easement ${version()}. Made by dabloonery.` }),
        el(doc, "button", { class: "db-btn", type: "button", text: "About Easement", onclick: () => api.showAbout() })));
  };

  const version = () => root.chrome?.runtime?.getManifest?.().version || "dev";

  MCW.buildAbout = function (doc) {
    const egg = el(doc, "p", { class: "db-egg", hidden: true, text: "Be it ordained: this tool shall do its job and then get out of the way." });
    let clicks = 0;
    const dot = el(doc, "span", { class: "db-led db-led--signature" });
    dot.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (++clicks >= 3) egg.hidden = false; });
    const mark = el(doc, "span", { html: MCW.markSvg(36) });
    return el(doc, "div", { class: "db-body db-about" },
      mark,
      el(doc, "div", {},
        el(doc, "p", { class: "mcw-about-name", text: "Easement" }),
        el(doc, "p", { class: "db-meta", text: `Version ${version()}` })),
      el(doc, "p", { text: "Adds Pin, Cite, and Copy table buttons to code pages on Municode, eCode360, and American Legal." }),
      el(doc, "p", { class: "db-soft", text: "Your pins and settings stay in this browser. Easement doesn't send anything anywhere." }),
      el(doc, "a", { class: "db-credit", href: "https://github.com/dabloonery/easement/issues", target: "_blank", rel: "noopener" },
        "Send feedback or report a problem", el(doc, "span", { class: "db-sr-only", text: " (opens in a new tab)" })),
      el(doc, "a", { class: "db-credit", href: "https://dabloonery.com", target: "_blank", rel: "noopener" },
        dot, "Made by dabloonery", el(doc, "span", { class: "db-sr-only", text: " (opens in a new tab)" })),
      egg);
  };
})(globalThis);
