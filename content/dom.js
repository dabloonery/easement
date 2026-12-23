// Reading the page: table cells, readable text, and a safe copy of a section's markup.
// Runs in the content script. Pure logic lives in lib/core.js.
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});
  const { clean } = MCW;

  // Text of a node with footnote markers kept as [n], so "CH<sup>12</sup>" never becomes "CH12".
  function cellText(node) {
    let out = "";
    const walk = (n) => {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "BUTTON" || isHidden(n)) return;
      if (tag === "BR") { out += " "; return; }
      if (tag === "SUP") { const t = clean(n.textContent); if (t) out += ` [${t}]`; return; }
      for (const c of n.childNodes) walk(c);
      if (/^(P|DIV|LI)$/.test(tag)) out += " ";
    };
    walk(node);
    return clean(out);
  }

  function isHidden(el) {
    return el.hidden || el.getAttribute?.("aria-hidden") === "true" || el.classList?.contains("sr-only")
      || el.classList?.contains("visually-hidden") || el.classList?.contains("mcw-host");
  }

  // <table> -> rows of { text, colspan, rowspan, header } for MCW.normalizeTable.
  function readTableCells(table) {
    const rows = [];
    for (const tr of table.rows) {
      if (tr.closest("table") !== table) continue; // skip rows of nested tables
      rows.push([...tr.cells].map((cell) => ({
        text: cellText(cell),
        colspan: cell.colSpan || 1,
        rowspan: cell.rowSpan || 1,
        header: cell.tagName === "TH",
      })));
    }
    return rows;
  }

  function readTable(table) {
    const t = MCW.normalizeTable(readTableCells(table));
    const cap = table.caption ? cellText(table.caption) : "";
    if (cap) t.caption.unshift(cap);
    return t;
  }

  // One-column "tables" are lists, or the boxes eCode360 puts around pictures and captions: text, not
  // something to line up in a spreadsheet.
  function tableColumns(table) {
    return Math.max(0, ...[...table.rows].map((r) => [...r.cells].reduce((n, c) => n + (c.colSpan || 1), 0)));
  }
  const isGrid = (table) => table.rows.length >= 2 && tableColumns(table) >= 2;

  // Pins don't keep pictures, so each one leaves a note where it was. Icons don't count.
  const PICTURE_NOTE = " [Picture not saved] ";
  function isPicture(n) {
    if (n.tagName.toUpperCase() !== "IMG" || n.getAttribute("role") === "presentation") return false;
    return !(n.complete && n.naturalWidth && Math.max(n.width, n.height) <= 24);
  }

  // ---- Readable text, one paragraph per block ------------------------------------
  const BLOCK = /^(P|DIV|LI|H[1-6]|TABLE|TR|UL|OL|BLOCKQUOTE|SECTION|ARTICLE|PRE|DL|DT|DD)$/;
  // "(A)", "1.", "(iv)" on their own: Municode puts the marker and the text in separate blocks.
  const MARKER = /^\(?[A-Za-z0-9]{1,5}[.)]$/;

  // notePictures is for pins; Find on the page searches only the page's own words.
  function readableText(rootEl, skip = [], { notePictures = false } = {}) {
    const paras = [];
    let buf = "";
    const flush = () => { const t = clean(buf); if (t) paras.push(t); buf = ""; };
    const walk = (n) => {
      if (n.nodeType === 3) { buf += n.nodeValue; return; }
      if (n.nodeType !== 1 || isHidden(n)) return;
      if (/^(SCRIPT|STYLE|BUTTON|SVG|INPUT|SELECT|TEXTAREA|NOSCRIPT)$/i.test(n.tagName)) return;
      if (skip.some((s) => n.matches?.(s))) return;
      if (notePictures && isPicture(n)) { buf += PICTURE_NOTE; return; }
      if (n.tagName === "TABLE" && tableColumns(n) >= 2) {
        flush();
        const t = readTable(n);
        paras.push(MCW.tableToMarkdown(t));
        return;
      }
      if (n.tagName === "BR") { buf += " "; return; }
      if (n.tagName === "SUP") { const t = clean(n.textContent); if (t) buf += `[${t}]`; return; }
      const block = BLOCK.test(n.tagName);
      if (block) flush();
      for (const c of n.childNodes) walk(c);
      if (block) flush();
    };
    walk(rootEl);
    // Join lone markers with the paragraph after them.
    const out = [];
    for (let i = 0; i < paras.length; i += 1) {
      if (MARKER.test(paras[i]) && i + 1 < paras.length) { out.push(`${paras[i]} ${paras[i + 1]}`); i += 1; }
      else out.push(paras[i]);
    }
    return out.join("\n\n");
  }

  // ---- Safe markup -----------------------------------------------------------------
  // Rebuilds a section from an allow-list of tags with no attributes except table spans.
  // Used both when pinning (to store) and when showing a pin (in case storage was edited).
  const KEEP = new Set(["P", "OL", "UL", "LI", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD", "CAPTION",
    "SUP", "SUB", "BR", "B", "STRONG", "I", "EM", "U", "BLOCKQUOTE", "DL", "DT", "DD", "PRE"]);
  const AS_PARA = new Set(["DIV", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "ARTICLE", "HEADER", "FOOTER"]);
  const DROP = new Set(["SCRIPT", "STYLE", "BUTTON", "SVG", "INPUT", "SELECT", "TEXTAREA", "NOSCRIPT", "IFRAME",
    "OBJECT", "EMBED", "IMG", "VIDEO", "AUDIO", "CANVAS", "FORM", "TEMPLATE", "LINK", "META"]);

  function sanitizeInto(src, dest, doc, skip = [], notePictures = false) {
    for (const n of src.childNodes) {
      if (n.nodeType === 3) { dest.append(doc.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toUpperCase();
      if (isHidden(n) || skip.some((s) => n.matches?.(s))) continue;
      if (notePictures && isPicture(n)) { dest.append(doc.createTextNode(PICTURE_NOTE)); continue; }
      if (DROP.has(tag)) continue;
      let out = null;
      if (KEEP.has(tag)) out = doc.createElement(tag.toLowerCase());
      else if (AS_PARA.has(tag)) out = doc.createElement(hasBlockChild(n) ? "div" : "p");
      if (out && (tag === "TD" || tag === "TH")) {
        const cs = Math.min(1000, parseInt(n.getAttribute("colspan"), 10) || 1);
        const rs = Math.min(1000, parseInt(n.getAttribute("rowspan"), 10) || 1);
        if (cs > 1) out.setAttribute("colspan", String(cs));
        if (rs > 1) out.setAttribute("rowspan", String(rs));
      }
      sanitizeInto(n, out || dest, doc, skip, notePictures);
      if (out) dest.append(out);
    }
  }
  function hasBlockChild(el) {
    for (const c of el.children) if (BLOCK.test(c.tagName) || AS_PARA.has(c.tagName)) return true;
    return false;
  }

  // Returns a sanitized HTML string for storage.
  function safeHtml(src, skip = []) {
    const doc = document.implementation.createHTMLDocument("");
    const box = doc.createElement("div");
    sanitizeInto(src, box, doc, skip, true);
    return box.innerHTML.replace(/\s{2,}/g, " ").trim();
  }

  // Turns stored HTML back into nodes for `doc`, sanitizing again on the way.
  function safeFragment(html, doc = document) {
    const parsed = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
    const frag = doc.createDocumentFragment();
    const box = parsed.body.firstElementChild;
    if (box) sanitizeInto(box, frag, doc);
    return frag;
  }

  // A backup file the person chose -> { pins, skipped }, with every pin's markup sanitized before it's saved.
  async function readBackupFile(file) {
    const { pins, skipped } = MCW.parseBackup(await file.text());
    for (const pin of pins) {
      if (!pin.html) continue;
      const box = document.implementation.createHTMLDocument("").createElement("div");
      box.append(safeFragment(pin.html, box.ownerDocument));
      pin.html = box.innerHTML;
    }
    return { pins, skipped };
  }

  // Opens the file picker. The input is never added to the page, so the site's own scripts can't reach it.
  // Resolves to the chosen file, or null if the person cancels.
  function chooseBackupFile() {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
      input.addEventListener("change", () => resolve(input.files[0] || null));
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
  }

  // The subsection a selection sits in, like "(B)(2)", read from the markers that start the
  // paragraphs above it ("(B)", "2.", eCode360's "A." list numbers). Tables are skipped.
  function subsectionPinpoint(contentEl, range) {
    if (!range || !contentEl.contains(range.startContainer)) return "";
    const blocks = [...contentEl.querySelectorAll("*")]
      .filter((el) => BLOCK.test(el.tagName) && !hasBlockChild(el) && !el.closest("table"));
    const markersBefore = (container, offset) => {
      const point = document.createRange();
      point.setStart(container, offset);
      return blocks.filter((el) => point.comparePoint(el, 0) <= 0).flatMap((el) => MCW.leadingMarkers(el.textContent));
    };
    const end = contentEl.contains(range.endContainer) ? [range.endContainer, range.endOffset] : [range.startContainer, range.startOffset];
    return MCW.pinpoint(markersBefore(range.startContainer, range.startOffset), markersBefore(...end));
  }

  Object.assign(MCW, { cellText, readTableCells, readTable, isGrid, readableText, safeHtml, safeFragment, readBackupFile, chooseBackupFile, subsectionPinpoint });
})(globalThis);
