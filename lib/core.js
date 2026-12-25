// Pure helpers shared by every context: text cleanup, table grids and exports, citations, word diff.
// No DOM, storage or network access here, so everything can be unit tested in Deno.
// Loaded as a classic script; everything hangs off globalThis.MCW.
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});

  // ---- Text ----------------------------------------------------------------------
  function clean(text) {
    return String(text ?? "").replace(/[\s ​]+/g, " ").trim();
  }

  // "§ 25-2-32 - ZONING DISTRICTS AND MAP CODES." -> { number: "§ 25-2-32", heading: "ZONING DISTRICTS AND MAP CODES" }
  const LABEL_RE = /^((?:§+|Sec(?:tion|\.)?|Article|Art\.|Chapter|Ch\.|Division|Div\.|Title|Part|Appendix|Rule)\s*[\dA-Za-z][\w.\-:()]*)\s*[-–—:.]*\s*(.*)$/i;
  // Codes that print the number alone: "17.08.010 - Definitions", "30-142. Setbacks", "101 - Short title".
  // Three or more parts always count. Two parts need a separator after them or two digits at the end, so
  // "1.5 story dwellings" stays a heading; a single number needs a spaced dash. Years never count.
  const BARE_RE = /^(\d+[A-Za-z]{0,2}(?:[.\-–:](?:[A-Z]{1,2}[.\-–:])?\d+[A-Za-z]{0,2}){2,}(?![\w-])|\d+[A-Za-z]{0,2}[.\-–:]\d+[A-Za-z]{0,2}(?=\s+[-–—]\s|[.:](?:\s|$)|$)|\d+[A-Za-z]{0,2}[.\-–:]\d{2,}[A-Za-z]{0,2}(?=\s)|\d+[A-Za-z]?(?=\s+[-–—]\s))\s*[-–—:.]*\s*(.*)$/;
  const YEARS_RE = /^(?:19|20)\d{2}(?:[-–](?:(?:19|20)\d{2}|\d{2}))?$/;
  function parseSectionLabel(raw) {
    const text = clean(raw);
    const bare = text.match(BARE_RE);
    if (bare && !YEARS_RE.test(bare[1])) return { number: bare[1], heading: stripEndPeriod(bare[2]) };
    const m = text.match(LABEL_RE);
    if (!m) return { number: "", heading: stripEndPeriod(text) };
    return { number: clean(m[1]).replace(/[.:]$/, ""), heading: stripEndPeriod(m[2]) };
  }
  function stripEndPeriod(s) {
    return clean(s).replace(/\.$/, "");
  }

  // "Albuquerque, NM" from the breadcrumb (state first, then the place); failing that, from the code's
  // name in the address, which ends in the state ("albuquerque_nm").
  function amlegalPlace(crumbs = [], code = "") {
    if (crumbs.length >= 2 && /^[A-Z]{2}$/.test(crumbs[0])) return `${crumbs[1]}, ${crumbs[0]}`;
    const m = code.match(/^([a-z0-9_]+?)_([a-z]{2})$/);
    if (!m) return "";
    const place = m[1].split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    return `${place}, ${m[2].toUpperCase()}`;
  }

  // ---- Tables --------------------------------------------------------------------
  // Input: rows of raw cells { text, colspan, rowspan, header } as read from the page.
  // Output: { caption: string[], headers: string[], rows: string[][] } with every merged
  // cell expanded, so columns never shift when pasted into a spreadsheet.
  function normalizeTable(rawRows) {
    const grid = []; // grid[r][c] = { text, header, span, from }; from is the column a merged cell starts in
    const carry = []; // per column: { cell, left } for rowspans still running
    rawRows.forEach((cells, r) => {
      const row = (grid[r] = []);
      let c = 0;
      const takeCarry = () => {
        while (carry[c] && carry[c].left > 0) {
          row[c] = carry[c].cell;
          carry[c].left -= 1;
          c += 1;
        }
      };
      for (const cell of cells) {
        takeCarry();
        const colspan = Math.max(1, Math.min(1000, cell.colspan | 0 || 1));
        const rowspan = Math.max(1, Math.min(1000, cell.rowspan | 0 || 1));
        const merged = { text: clean(cell.text), header: !!cell.header, span: colspan, from: c };
        for (let k = 0; k < colspan; k += 1) {
          row[c + k] = merged;
          if (rowspan > 1) carry[c + k] = { cell: merged, left: rowspan - 1 };
        }
        c += colspan;
      }
      takeCarry();
    });

    const width = grid.reduce((w, row) => Math.max(w, row.length), 0);
    if (width === 0) return { caption: [], headers: [], rows: [] };
    const filled = grid.map((row) => Array.from({ length: width }, (_, i) => row[i] || { text: "", header: false, span: 1, from: i }));

    // A row that is one cell spanning the whole table is a title, a key or a group label.
    const isFullWidth = (row) => width > 1 && row[0].span >= width;

    let i = 0;
    const caption = [];
    while (i < filled.length && isFullWidth(filled[i])) {
      if (filled[i][0].text) caption.push(filled[i][0].text);
      i += 1;
    }

    // Header rows: consecutive rows made only of <th>.
    const headerRows = [];
    while (i < filled.length && !isFullWidth(filled[i]) && filled[i].every((cell) => cell.header || !cell.text)
      && filled[i].some((cell) => cell.header)) {
      headerRows.push(filled[i]);
      i += 1;
    }
    // No <th>: the first row is a header only when it looks like one of a grid (an empty corner
    // over a column of row labels, as in Municode's site development tables). Otherwise every
    // row is data; eCode360 draws plain lists as tables with no header at all.
    if (headerRows.length === 0 && i < filled.length && !isFullWidth(filled[i])) {
      const first = filled[i];
      const below = filled.slice(i + 1).filter((row) => !isFullWidth(row));
      const labeled = below.filter((row) => row[0].text).length;
      if (width >= 3 && !first[0].text && first.slice(1).every((cell) => cell.text) && below.length
        && labeled * 2 > below.length) {
        headerRows.push(first);
        i += 1;
      }
    }
    let headers = Array.from({ length: width }, (_, col) => {
      const parts = [];
      for (const row of headerRows) {
        const t = row[col].text;
        if (t && parts[parts.length - 1] !== t) parts.push(t);
      }
      return parts.join(" / ");
    });

    // A merged cell's value belongs to every column it covers: in a use table, a blank reads as "not
    // permitted". The exception is a row label merged across label columns (same header), written once.
    const repeatsLabel = (cell, col) => cell.from === 0 && col > 0 && headers[col] === headers[0];
    let rows = [];
    for (; i < filled.length; i += 1) {
      const row = filled[i];
      if (isFullWidth(row)) rows.push([row[0].text, ...Array(width - 1).fill("")]);
      else rows.push(row.map((cell, col) => (repeatsLabel(cell, col) ? "" : cell.text)));
    }

    // Drop columns that are empty everywhere (indent columns in eCode360 tables).
    const keep = headers.map((h, col) => h || rows.some((row) => row[col]));
    if (keep.some(Boolean) && !keep.every(Boolean)) {
      headers = headers.filter((_, col) => keep[col]);
      rows = rows.map((row) => row.filter((_, col) => keep[col]));
    }
    return { caption, headers, rows };
  }

  function mdCell(text) {
    return clean(text).replace(/\\/g, "\\\\").replace(/\|/g, "\\|") || " ";
  }
  function tableToMarkdown(table) {
    const out = [];
    for (const line of table.caption) out.push(`**${line.replace(/\*/g, "\\*")}**`, "");
    const head = table.headers.length ? table.headers : (table.rows[0] || []).map(() => "");
    out.push(`| ${head.map(mdCell).join(" | ")} |`);
    out.push(`| ${head.map(() => "---").join(" | ")} |`);
    for (const row of table.rows) out.push(`| ${row.map(mdCell).join(" | ")} |`);
    return out.join("\n");
  }

  // A cell a spreadsheet would run as a formula ("=HYPERLINK(...)", "@SUM", "+A1") gets a leading
  // apostrophe. Numbers like "-5" or "+10%" and a lone "-" are left alone.
  const looksLikeFormula = (t) => /^[=@\t\r]/.test(t) || (/^[+-]./.test(t) && !/^[+-]\d[\d.,]*%?$/.test(t));
  const defuse = (t) => (looksLikeFormula(t) ? `'${t}` : t);
  function csvCell(text) {
    const t = defuse(String(text ?? ""));
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }
  // The table's title and key ("P = Permitted ...") go above the grid, one row each, so tables pasted from
  // several cities can still be told apart and read.
  function titleRows(table) {
    const width = Math.max(1, table.headers.length, ...table.rows.map((row) => row.length));
    return table.caption.map((line) => [line, ...Array(width - 1).fill("")]);
  }
  function tableToCSV(table) {
    const lines = titleRows(table).map((row) => row.map(csvCell).join(","));
    if (table.headers.some(Boolean)) lines.push(table.headers.map(csvCell).join(","));
    for (const row of table.rows) lines.push(row.map(csvCell).join(","));
    return lines.join("\r\n") + "\r\n";
  }
  // Tab-separated text pastes straight into Excel, Sheets and Numbers as cells.
  function tableToTSV(table) {
    const cell = (t) => defuse(String(t ?? "").replace(/[\t\r\n]+/g, " "));
    const lines = [];
    for (const row of titleRows(table)) lines.push(row.map(cell).join("\t"));
    if (table.headers.some(Boolean)) lines.push(table.headers.map(cell).join("\t"));
    for (const row of table.rows) lines.push(row.map(cell).join("\t"));
    return lines.join("\n");
  }

  // Cells a spreadsheet would quietly change when pasted: formulas, dates ("10-15", "1/2", "Mar 5"),
  // times ("2:1"), leading zeros ("05"), powers of ten ("2E1") and negatives ("(1)").
  const MONTH = "(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december)";
  const CHANGES = [/^\d{1,4}\s*[-/]\s*\d{1,4}(?:\s*[-/]\s*\d{1,4})?$/, /^\d+:\d+(?::\d+)?$/, /^0\d+$/, /^\d+(?:\.\d+)?e\d+$/i, /^\(\d[\d.,]*\)$/,
    new RegExp(`^${MONTH}[-.,\\s]*\\d{1,4}(?:[-,\\s]+\\d{2,4})?$`, "i"), new RegExp(`^\\d{1,2}[-\\s]*${MONTH}(?:[-.,\\s]*\\d{2,4})?$`, "i")];
  function needsTextCell(text) {
    const t = clean(text);
    return looksLikeFormula(t) || CHANGES.some((re) => re.test(t));
  }
  // The same table as HTML, which spreadsheets read first. Only the cells above are marked as text, so real
  // numbers still add up: Excel reads the mso-number-format code, Google Sheets reads data-sheets-value
  // (its own clipboard markup, where 2 means text).
  function tableToHtml(table) {
    const asText = (t) => ` style="mso-number-format:'\\@'" data-sheets-value="${escHtml(JSON.stringify({ 1: 2, 2: String(t) }))}"`;
    const cell = (tag) => (t) => `<${tag}${needsTextCell(t) ? asText(t) : ""}>${escHtml(t)}</${tag}>`;
    const row = (tag, cells) => `<tr>${cells.map(cell(tag)).join("")}</tr>`;
    const head = table.headers.some(Boolean) ? row("th", table.headers) : "";
    const top = titleRows(table).map((r) => row("td", r)).join("");
    return `<table>${top}${head}${table.rows.map((r) => row("td", r)).join("")}</table>`;
  }

  // ---- Citations -----------------------------------------------------------------
  // Bluebook table T10 abbreviations for US states and DC.
  const STATES = {
    AL: ["Alabama", "Ala."], AK: ["Alaska", "Alaska"], AZ: ["Arizona", "Ariz."], AR: ["Arkansas", "Ark."],
    CA: ["California", "Cal."], CO: ["Colorado", "Colo."], CT: ["Connecticut", "Conn."], DE: ["Delaware", "Del."],
    DC: ["District of Columbia", "D.C."], FL: ["Florida", "Fla."], GA: ["Georgia", "Ga."], HI: ["Hawaii", "Haw."],
    ID: ["Idaho", "Idaho"], IL: ["Illinois", "Ill."], IN: ["Indiana", "Ind."], IA: ["Iowa", "Iowa"],
    KS: ["Kansas", "Kan."], KY: ["Kentucky", "Ky."], LA: ["Louisiana", "La."], ME: ["Maine", "Me."],
    MD: ["Maryland", "Md."], MA: ["Massachusetts", "Mass."], MI: ["Michigan", "Mich."], MN: ["Minnesota", "Minn."],
    MS: ["Mississippi", "Miss."], MO: ["Missouri", "Mo."], MT: ["Montana", "Mont."], NE: ["Nebraska", "Neb."],
    NV: ["Nevada", "Nev."], NH: ["New Hampshire", "N.H."], NJ: ["New Jersey", "N.J."], NM: ["New Mexico", "N.M."],
    NY: ["New York", "N.Y."], NC: ["North Carolina", "N.C."], ND: ["North Dakota", "N.D."], OH: ["Ohio", "Ohio"],
    OK: ["Oklahoma", "Okla."], OR: ["Oregon", "Or."], PA: ["Pennsylvania", "Pa."], RI: ["Rhode Island", "R.I."],
    SC: ["South Carolina", "S.C."], SD: ["South Dakota", "S.D."], TN: ["Tennessee", "Tenn."], TX: ["Texas", "Tex."],
    UT: ["Utah", "Utah"], VT: ["Vermont", "Vt."], VA: ["Virginia", "Va."], WA: ["Washington", "Wash."],
    WV: ["West Virginia", "W. Va."], WI: ["Wisconsin", "Wis."], WY: ["Wyoming", "Wyo."],
  };
  const STATE_BY_NAME = Object.fromEntries(Object.entries(STATES).map(([code, [name]]) => [name.toLowerCase(), code]));

  // "Town of East Greenbush, NY" -> { place: "East Greenbush", state: "NY" }
  function splitJurisdiction(jurisdiction) {
    const text = clean(jurisdiction);
    const m = text.match(/^(.*?),\s*([A-Za-z .]+)$/);
    let place = text;
    let state = "";
    if (m) {
      const tail = clean(m[2]).replace(/\./g, "");
      const code = tail.length === 2 ? tail.toUpperCase() : STATE_BY_NAME[tail.toLowerCase()];
      if (code && STATES[code]) {
        place = m[1];
        state = code;
      }
    }
    place = place
      .replace(/^(?:City|Town|Village|Borough|City and County|Unified Government|Consolidated Government|Metropolitan Government)\s+of\s+/i, "")
      .replace(/^Township\s+of\s+(.+)$/i, "$1 Township")
      .replace(/^County\s+of\s+(.+)$/i, "$1 County")
      .replace(/^Parish\s+of\s+(.+)$/i, "$1 Parish");
    return { place: clean(place), state };
  }

  function sectionMark(number) {
    const n = clean(number);
    if (!n) return "";
    if (/^§/.test(n)) return n.replace(/^§+\s*/, "§ ");
    if (/^sec(?:tion|\.)?\s*/i.test(n)) return n.replace(/^sec(?:tion|\.)?\s*/i, "§ ");
    if (/^[\d]/.test(n)) return `§ ${n}`;
    return n;
  }

  // ---- Subsection pinpoints --------------------------------------------------------
  // The markers a paragraph starts with: "(B)(2) Text" -> ["B", "2"], "A. Text" -> ["A"].
  function leadingMarkers(text) {
    const t = String(text ?? "").replace(/^\s+/, "");
    const parens = t.match(/^(?:\((?:[A-Za-z]{1,5}|\d{1,3})\)\s*)+/);
    if (parens) return [...parens[0].matchAll(/\(([A-Za-z]{1,5}|\d{1,3})\)/g)].map((m) => m[1]);
    const dotted = t.match(/^([A-Z]{1,2}|[a-z]|[ivxl]{2,5}|[IVXL]{2,5}|\d{1,3})\.(?:\s|$)/);
    return dotted ? [dotted[1]] : [];
  }

  const ROMAN = /^(?=[ivxl]+$)x{0,3}(ix|iv|v?i{0,3})$|^(?=[IVXL]+$)X{0,3}(IX|IV|V?I{0,3})$/;
  function markerKinds(label) {
    if (/^\d+$/.test(label)) return ["digit"];
    const lower = label === label.toLowerCase();
    const letter = /^([a-zA-Z])\1?$/.test(label) ? [lower ? "lower" : "upper"] : [];
    const roman = ROMAN.test(label) ? [lower ? "roman" : "ROMAN"] : [];
    return [...letter, ...roman];
  }
  const prevLetter = (label) => String.fromCharCode(label.charCodeAt(0) - 1);

  // Walks the markers in reading order and returns the open path, e.g. ["B", "2"].
  // Each marker style (A, 1, a, i, ...) is one level; seeing a style again closes the levels below it.
  function subsectionPath(markers) {
    const stack = [];
    for (const label of markers) {
      const kinds = markerKinds(label);
      if (!kinds.length) continue;
      let kind = kinds[0];
      if (kinds.length > 1) {
        // "i" after "h" is a letter; "i" under "(a)" is a roman numeral.
        const letter = stack.find((e) => e.kind === kinds[0]);
        const roman = stack.find((e) => e.kind === kinds[1]);
        if (letter && label.length === 1 && letter.label === prevLetter(label)) kind = kinds[0];
        else if (roman || letter) kind = kinds[1];
      }
      const at = stack.findIndex((e) => e.kind === kind);
      if (at >= 0) stack.length = at;
      stack.push({ kind, label });
    }
    return stack.map((e) => e.label);
  }

  // startMarkers/endMarkers: markers before the start and the end of the selection.
  // A selection across subsections cites what they share: (B)(1) to (B)(3) -> "(B)".
  function pinpoint(startMarkers, endMarkers = startMarkers) {
    const a = subsectionPath(startMarkers);
    const b = subsectionPath(endMarkers);
    const out = [];
    for (let i = 0; i < a.length && a[i] === b[i]; i++) out.push(`(${a[i]})`);
    return out.join("");
  }

  // The year of the code's version, or "" when the page didn't show one. Never today's year: a wrong
  // year in a citation is worse than a missing one.
  function yearOf(version) {
    return String(version || "").match(/\b(19|20)\d{2}\b/)?.[0] || "";
  }

  // Pins saved before bare numbers were read have the number inside the heading ("17.08.010 - Definitions").
  const withNumber = (section) => (clean(section.number) ? section : { ...section, ...parseSectionLabel(section.heading) });

  // What a citation had to leave out, for the receipt; "" when nothing is missing.
  function citationNote(section, style) {
    return [
      !clean(withNumber(section).number) && "No section number found in this heading.",
      style === "bluebook" && !yearOf(section.version) && "No code year found, so it's left out.",
    ].filter(Boolean).join(" ");
  }

  // section: { jurisdiction, codeTitle, number, heading, url, version }
  // style: "plain" | "bluebook" | "markdown"; opts: { quote, pinpoint, includeLink }
  // pinpoint is the subsection the quote sits in, like "(B)(2)"; it's added right after the number.
  function formatCitation(raw, style, opts = {}) {
    const section = withNumber(raw);
    const { place, state } = splitJurisdiction(section.jurisdiction);
    const code = clean(section.codeTitle) || "Code";
    const number = sectionMark(section.number);
    const mark = number && opts.pinpoint ? `${number}${clean(opts.pinpoint)}` : number;
    const heading = clean(section.heading);
    const url = section.url || "";
    const quote = clean(opts.quote);
    const link = opts.includeLink !== false && url;

    if (style === "bluebook") {
      const where = state ? `${place}, ${STATES[state][1]}` : place;
      const year = yearOf(section.version);
      const cite = `${where}, ${code}${mark ? ` ${mark}` : ""}${year ? ` (${year})` : ""}`;
      const body = quote ? `"${quote}" ${cite}.` : `${cite}.`;
      return link ? `${body} ${url}` : body;
    }
    const where = state ? `${place}, ${state}` : place;
    const cite = `${where} ${code}${mark ? ` ${mark}` : ""}`;
    if (style === "markdown") {
      const label = heading ? `${cite}, ${heading}` : cite;
      const ref = link ? `[${label}](${url})` : label;
      if (!quote) return ref;
      return `> ${quote}\n>\n> ${ref}`;
    }
    const plain = heading ? `${cite}, ${heading}` : cite;
    const body = quote ? `"${quote}" (${plain})` : plain;
    return link ? `${body}. ${url}` : `${body}.`;
  }

  // ---- Word diff (Myers, O(ND)) -----------------------------------------------------
  function tokenize(text) {
    return String(text ?? "").match(/\s+|[^\s]+/g) || [];
  }

  // Returns [{ op: "eq" | "add" | "del", text }], merged into runs, or null when the two texts
  // differ in more than maxEdits words (memory grows with the square of the edits).
  function diffWords(a, b, maxEdits = 3000) {
    const A = tokenize(a);
    const B = tokenize(b);
    const n = A.length;
    const m = B.length;
    const max = Math.min(n + m, maxEdits);
    const offset = max + 1;
    const v = new Int32Array(2 * max + 3);
    // trace[d] keeps only the part of v that step d can read: k in [-d-1, d+1].
    const trace = [];
    const at = (d, k) => trace[d][k + d + 1];
    let found = false;
    outer: for (let d = 0; d <= max; d += 1) {
      trace.push(v.slice(offset - d - 1, offset + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && A[x] === B[y]) { x += 1; y += 1; }
        v[offset + k] = x;
        if (x >= n && y >= m) { found = true; break outer; }
      }
    }
    if (!found) return null;

    // Walk the trace back to build the edit script.
    const ops = [];
    let x = n;
    let y = m;
    for (let d = trace.length - 1; d >= 0; d -= 1) {
      const k = x - y;
      const prevK = k === -d || (k !== d && at(d, k - 1) < at(d, k + 1)) ? k + 1 : k - 1;
      const prevX = at(d, prevK);
      const prevY = prevX - prevK;
      while (x > prevX && y > prevY) { ops.push({ op: "eq", text: A[x - 1] }); x -= 1; y -= 1; }
      if (d > 0) {
        if (x === prevX) ops.push({ op: "add", text: B[y - 1] });
        else ops.push({ op: "del", text: A[x - 1] });
      }
      x = prevX;
      y = prevY;
    }
    ops.reverse();

    const runs = [];
    for (const o of ops) {
      const last = runs[runs.length - 1];
      if (last && last.op === o.op) last.text += o.text;
      else runs.push({ ...o });
    }
    return runs;
  }

  function diffStats(runs) {
    const words = (t) => (t.match(/[^\s]+/g) || []).length;
    let added = 0, removed = 0, same = 0;
    for (const r of runs) {
      if (r.op === "add") added += words(r.text);
      else if (r.op === "del") removed += words(r.text);
      else same += words(r.text);
    }
    return { added, removed, same };
  }

  // Pin links come from storage; only plain https links are ever turned back into hrefs.
  function safeUrl(raw) {
    try {
      const u = new URL(String(raw ?? ""));
      return u.protocol === "https:" ? u.href : "";
    } catch {
      return "";
    }
  }

  // ---- Files ------------------------------------------------------------------------
  function safeFilename(...parts) {
    return parts
      .map((p) => clean(p).replace(/§/g, "sec").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-"))
      .filter(Boolean)
      .join("_")
      .slice(0, 120) || "table";
  }

  // How current a saved copy is: "Code version OCT 14, 2026 · pinned Dec 23, 2026". Says so when the page
  // didn't show a version, since a missing date looks the same as a forgotten one.
  function versionNote(pin) {
    const version = clean(pin.version);
    const at = Number(pin.pinnedAt) || 0;
    const day = at > 0 && new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    return [version ? `Code version ${version}` : "Code version not shown on the page", day && `pinned ${day}`].filter(Boolean).join(" · ");
  }

  // A pin's text as paragraphs. Tables are saved in it as Markdown rows, which need their line breaks.
  const paragraphs = (text) => String(text || "").split(/\n{2,}/).map((para) => (/^\s*\|/.test(para) ? para.trim() : clean(para))).filter(Boolean);

  // Pinned sections as one Markdown document, for memos and notes.
  function pinsToMarkdown(pins, style, opts = {}) {
    const out = ["# Pinned code sections", ""];
    for (const p of pins) {
      out.push(`## ${clean(`${p.number} ${p.heading}`)}`, "");
      out.push(`*${formatCitation(p, style === "markdown" ? "plain" : style, { ...opts, includeLink: false })}*`, "");
      if (safeUrl(p.url)) out.push(`Source: <${safeUrl(p.url)}>`, "");
      out.push(versionNote(p), "", ...paragraphs(p.text).flatMap((para) => [para, ""]));
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }


  // ---- Rich text for Word and Google Docs ------------------------------------------------
  const escHtml = (t) => String(t ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  MCW.escHtml = escHtml;

  // Pinned sections as one HTML document for the clipboard, so they paste into Word or Google Docs
  // with headings, citations and real tables. `p.html` is the sanitized copy saved when pinning
  // (only text, paragraphs, lists and tables survive), so it goes in as is; everything else is escaped.
  function pinsToHtml(pins, style, opts = {}) {
    const out = ["<h1>Pinned code sections</h1>"];
    for (const p of pins) {
      out.push(`<h2>${escHtml(clean(`${p.number} ${p.heading}`))}</h2>`);
      out.push(`<p><em>${escHtml(formatCitation(p, style === "markdown" ? "plain" : style, { ...opts, includeLink: false }))}</em></p>`);
      const url = safeUrl(p.url);
      if (url) out.push(`<p>Source: <a href="${escHtml(url)}">${escHtml(url)}</a></p>`);
      out.push(`<p>${escHtml(versionNote(p))}</p>`);
      if (p.html) out.push(p.html);
      else out.push(...paragraphs(p.text).map((para) => `<p>${escHtml(para)}</p>`));
    }
    return out.join("\n");
  }

  // The same, as plain text, for places that don't take formatting.
  function pinsToText(pins, style, opts = {}) {
    const out = [];
    for (const p of pins) {
      out.push(clean(`${p.number} ${p.heading}`), formatCitation(p, style === "markdown" ? "plain" : style, { ...opts, includeLink: false }));
      if (safeUrl(p.url)) out.push(safeUrl(p.url));
      out.push(versionNote(p), "", ...paragraphs(p.text).flatMap((para) => [para, ""]));
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  // Every pin's citation, one per line, for a table of authorities: grouped by place and code, then in
  // section order (§ 25-2-492 comes before § 25-2-1463). Markdown gets a bulleted list, since single
  // lines would run together.
  function pinsToCitations(pins, style, opts = {}) {
    const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
    const keys = (p) => [clean(p.jurisdiction), clean(p.codeTitle), sectionMark(withNumber(p).number), clean(p.heading)];
    return pins.map((p) => ({ p, k: keys(p) }))
      .sort((a, b) => a.k.reduce((d, key, i) => d || order.compare(key, b.k[i]), 0))
      .map(({ p }) => `${style === "markdown" ? "- " : ""}${formatCitation(p, style, opts)}`)
      .join("\n") + (pins.length ? "\n" : "");
  }

  // ---- Backup file -------------------------------------------------------------------
  // One JSON file with every pin. Reading one back trusts nothing in it: only these fields are kept,
  // and callers sanitize `html` before saving (readBackupFile in content/dom.js).
  // A new field on a pin has to be added here, or a restored pin loses it.
  const BACKUP_VERSION = 1;
  const PIN_FIELDS = ["id", "platform", "jurisdiction", "codeTitle", "version", "number", "heading", "url", "text", "html"];
  function pinsToBackup(pins, now = new Date()) {
    return JSON.stringify({ app: "easement", backupVersion: BACKUP_VERSION, savedAt: now.toISOString(), pins }, null, 2) + "\n";
  }
  // Returns { pins, skipped }, or throws an Error whose message can be shown as is.
  function parseBackup(json) {
    let data = null;
    try { data = JSON.parse(String(json ?? "").replace(/^\uFEFF/, "")); } catch { /* handled below */ }
    if (data?.app !== "easement" || !Array.isArray(data.pins)) throw new Error("That isn't an Easement backup. Choose the .json file you downloaded from Settings.");
    if (!(Number(data.backupVersion) <= BACKUP_VERSION)) throw new Error("That backup is from a newer version of Easement. Update Easement, then try again.");
    const byId = new Map();
    let skipped = 0;
    for (const raw of data.pins) {
      const pin = {};
      for (const f of PIN_FIELDS) pin[f] = typeof raw?.[f] === "string" ? raw[f] : "";
      pin.url = safeUrl(pin.url);
      pin.pinnedAt = Number(raw?.pinnedAt) > 0 ? Number(raw.pinnedAt) : 0;
      if (!pin.id || !pin.url) skipped += 1;
      else byId.set(pin.id, pin);
    }
    return { pins: [...byId.values()], skipped };
  }
  // "Restored 3 pins. 2 were already here."
  function restoreSummary({ added, already, skipped }) {
    const n = (k) => `${k} pin${k === 1 ? "" : "s"}`;
    const out = [added ? `Restored ${n(added)}.` : already ? "Nothing to restore." : "That backup has no pins in it."];
    if (already) out.push(`${already} ${already === 1 ? "was" : "were"} already here.`);
    if (skipped) out.push(`${n(skipped)} couldn't be read.`);
    return out.join(" ");
  }

  // Section text without its tables. Tables are saved inside the text as Markdown blocks (one
  // paragraph each, every line starting with a pipe); Compare marks words in the prose only.
  function proseOnly(text) {
    return String(text ?? "").split(/\n{2,}/).filter((para) => !/^\s*\|/.test(para)).join("\n\n");
  }

  // Pins grouped by place and code, for the drawer. Groups come newest first (by their newest pin),
  // and pins inside a group newest first.
  function groupPins(pins) {
    const groups = new Map();
    for (const p of pins) {
      const key = `${clean(p.jurisdiction)}\u0000${clean(p.codeTitle)}`;
      if (!groups.has(key)) groups.set(key, { key, jurisdiction: clean(p.jurisdiction), codeTitle: clean(p.codeTitle), pins: [] });
      groups.get(key).pins.push(p);
    }
    const at = (p) => Number(p.pinnedAt) || 0;
    const list = [...groups.values()];
    for (const g of list) g.pins.sort((a, b) => at(b) - at(a));
    list.sort((a, b) => at(b.pins[0]) - at(a.pins[0]));
    return list;
  }

  // Headings as the drawer shows them: one publisher prints "SITE DEVELOPMENT REGULATIONS", another
  // "Accessory dwelling units". All-caps headings become sentence case so the list reads the same
  // way; words with digits (SF-2, R-1) stay as printed. Display only: citations keep the original.
  function displayHeading(heading) {
    const h = clean(heading);
    if (!h || /[a-z]/.test(h) || !/[A-Z]{2}/.test(h)) return h;
    const lower = h.toLowerCase().replace(/\S*\d\S*/g, (w) => w.toUpperCase());
    return lower.replace(/^[a-z]/, (m) => m.toUpperCase());
  }

  // ---- Find ----------------------------------------------------------------------
  // Words codes write as one word, two words or with a hyphen: "setback", "set back", "set-back".
  const COMPOUNDS = ["set back", "step back", "town house", "town home", "row house", "multi family", "drive way", "drive through",
    "side walk", "street scape", "foot print", "flood plain", "storm water", "day care", "child care", "car port", "roof top",
    "on site", "off site", "sub division", "non conforming", "non residential", "work force"]
    .map((pair) => new RegExp(`\\b(${pair.replace(" ", ")[ -]?(")})`, "gi"));
  // A regex for what the person typed: case-insensitive. A space or a hyphen between words matches either
  // one, and COMPOUNDS match with or without it. Hyphens beside a digit (25-2-492, R-1) stay as typed.
  // Returns null for queries too short to be useful.
  function findPattern(query) {
    const q = clean(query);
    if (q.length < 2) return null;
    const gap = "[\\s\\u2010-\\u2013-]";
    const src = COMPOUNDS.reduce((t, re) => t.replace(re, "$1\u0001$2"), q)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/ |(?<=[a-z])-(?=[a-z])/gi, `${gap}+`)
      .replace(/\u0001/g, `${gap}*`);
    return new RegExp(src, "gi");
  }

  // Matches of query in text: { count, snippets: [{ before, match, after }] }, with up to max
  // snippets and about `context` characters either side, cut at word boundaries.
  function findInText(text, query, { max = 2, context = 60 } = {}) {
    const re = findPattern(query);
    const body = clean(text);
    const out = { count: 0, snippets: [] };
    if (!re || !body) return out;
    for (const m of body.matchAll(re)) {
      out.count += 1;
      if (out.snippets.length >= max) continue;
      const start = m.index;
      const end = start + m[0].length;
      let before = body.slice(Math.max(0, start - context), start);
      let after = body.slice(end, end + context);
      if (start - context > 0) before = `…${before.replace(/^\S*\s/, "")}`;
      if (end + context < body.length) after = `${after.replace(/\s\S*$/, "")}…`;
      out.snippets.push({ before, match: m[0], after });
    }
    return out;
  }

  // "5 columns · 6 rows", counting the grid only, not the title and key rows above it.
  function tableSize(t) {
    const cols = Math.max(t.headers?.length || 0, ...(t.rows || []).map((r) => r.length));
    const rows = (t.rows || []).length;
    const n = (k, word) => `${k} ${word}${k === 1 ? "" : "s"}`;
    return `${n(cols, "column")} · ${n(rows, "row")}`;
  }

  // Which publisher a pin came from, for "Open on …".
  const SITE_NAMES = { municode: "Municode", ecode360: "eCode360", amlegal: "American Legal" };
  const siteName = (pin) => SITE_NAMES[pin?.platform] || "the code site";

  Object.assign(MCW, {
    clean, parseSectionLabel, amlegalPlace, normalizeTable, tableToMarkdown, tableToCSV, tableToTSV, tableToHtml, needsTextCell,
    STATES, splitJurisdiction, sectionMark, leadingMarkers, subsectionPath, pinpoint, formatCitation, citationNote, tokenize, diffWords, diffStats,
    safeFilename, safeUrl, pinsToMarkdown, pinsToHtml, pinsToText, pinsToCitations, versionNote, pinsToBackup, parseBackup, restoreSummary, proseOnly, groupPins, tableSize, siteName,
    findPattern, findInText, displayHeading,
  });
})(globalThis);
