// Unit tests for lib/core.js. Run with: deno task test
import "../lib/core.js";
import { assertEquals, assert } from "./assert.js";

const MCW = globalThis.MCW;
const C = (text, o = {}) => ({ text, colspan: 1, rowspan: 1, header: false, ...o });
const H = (text, o = {}) => C(text, { header: true, ...o });

Deno.test("section labels split into number and heading", () => {
  assertEquals(MCW.parseSectionLabel("§ 25-2-32 - ZONING DISTRICTS AND MAP CODES."), { number: "§ 25-2-32", heading: "ZONING DISTRICTS AND MAP CODES" });
  assertEquals(MCW.parseSectionLabel("Sec. 30-142. Setbacks."), { number: "Sec. 30-142", heading: "Setbacks" });
  assertEquals(MCW.parseSectionLabel("§ 57-2 Scope."), { number: "§ 57-2", heading: "Scope" });
  assertEquals(MCW.parseSectionLabel("ARTICLE 2. - ZONING DISTRICTS."), { number: "ARTICLE 2", heading: "ZONING DISTRICTS" });
  assertEquals(MCW.parseSectionLabel("Definitions."), { number: "", heading: "Definitions" });
});

Deno.test("section labels that start with a bare number keep the number", () => {
  assertEquals(MCW.parseSectionLabel("17.08.010 - Definitions."), { number: "17.08.010", heading: "Definitions" });
  assertEquals(MCW.parseSectionLabel("21A.24.010 GENERAL PROVISIONS"), { number: "21A.24.010", heading: "GENERAL PROVISIONS" });
  assertEquals(MCW.parseSectionLabel("30-142. Setbacks."), { number: "30-142", heading: "Setbacks" });
  assertEquals(MCW.parseSectionLabel("9-4.203: Fences"), { number: "9-4.203", heading: "Fences" });
  assertEquals(MCW.parseSectionLabel("8.04 Animals"), { number: "8.04", heading: "Animals" });
  assertEquals(MCW.parseSectionLabel("101 - Short title."), { number: "101", heading: "Short title" });
});

Deno.test("headings that only happen to start with a number aren't section numbers", () => {
  for (const h of ["100-Year floodplain", "1.5 story dwellings", "2019-2020 fee schedule", "2020 - Amendments", "24-hour uses", "3 or more units"]) {
    assertEquals(MCW.parseSectionLabel(h), { number: "", heading: h });
  }
});

Deno.test("Municode use table: title and key rows become the caption, group rows stay in column one", () => {
  // Shape copied from Austin, TX LDC § 25-2-491 (trimmed to 4 columns).
  const t = MCW.normalizeTable([
    [H("ZONING USE SUMMARY TABLE (LAND DEVELOPMENT CODE)", { colspan: 4 })],
    [H("P = Permitted Use C = Conditional Use Permit — = Not permitted", { colspan: 4 })],
    [H(""), H("LA"), H("RR"), H("SF-1")],
    [C("RESIDENTIAL USES", { colspan: 4 })],
    [C("Bed & Breakfast (Group 1)"), C("—"), C("—"), C("P")],
  ]);
  assertEquals(t.caption, ["ZONING USE SUMMARY TABLE (LAND DEVELOPMENT CODE)", "P = Permitted Use C = Conditional Use Permit — = Not permitted"]);
  assertEquals(t.headers, ["", "LA", "RR", "SF-1"]);
  assertEquals(t.rows, [["RESIDENTIAL USES", "", "", ""], ["Bed & Breakfast (Group 1)", "—", "—", "P"]]);
});

Deno.test("tables without <th> use the first row as headers", () => {
  // Austin § 25-2-492 site development table: all <td>, footnotes already turned into [n].
  const t = MCW.normalizeTable([
    [C(""), C("LA"), C("CH [12]")],
    [C("MINIMUM LOT SIZE (square feet):"), C("43,560"), C("[4]")],
  ]);
  assertEquals(t.headers, ["", "LA", "CH [12]"]);
  assertEquals(t.rows, [["MINIMUM LOT SIZE (square feet):", "43,560", "[4]"]]);
});

Deno.test("colspan and rowspan expand so columns never shift", () => {
  const t = MCW.normalizeTable([
    [H("District", { rowspan: 2 }), H("Setbacks (ft)", { colspan: 2 }), H("Height", { rowspan: 2 })],
    [H("Front"), H("Side")],
    [C("R-1", { rowspan: 2 }), C("25"), C("10"), C("35")],
    [C("20"), C("5"), C("30")],
  ]);
  assertEquals(t.headers, ["District", "Setbacks (ft) / Front", "Setbacks (ft) / Side", "Height"]);
  assertEquals(t.rows, [["R-1", "25", "10", "35"], ["R-1", "20", "5", "30"]]);
});

Deno.test("a merged body cell repeats its value under every column it covers", () => {
  const t = MCW.normalizeTable([
    [H("Use"), H("R-1"), H("R-2"), H("C-1")],
    [C("Duplex"), C("P", { colspan: 2 }), C("—")],
    [C("Signs"), C("See § 5", { colspan: 2, rowspan: 2 }), C("C")],
    [C("Kiosks"), C("P")],
    [C("Not allowed", { colspan: 2 }), C("P"), C("P")],
  ]);
  assertEquals(t.rows, [
    ["Duplex", "P", "P", "—"],
    ["Signs", "See § 5", "See § 5", "C"],
    ["Kiosks", "See § 5", "See § 5", "P"],
    ["Not allowed", "Not allowed", "P", "P"],
  ]);
});

Deno.test("a row label merged across label columns is written once", () => {
  const t = MCW.normalizeTable([
    [H("Use", { colspan: 2 }), H("R-1")],
    [C("Residential"), C("Duplex"), C("P")],
    [C("Group living", { colspan: 2 }), C("C")],
  ]);
  assertEquals(t.headers, ["Use", "Use", "R-1"]);
  assertEquals(t.rows, [["Residential", "Duplex", "P"], ["Group living", "", "C"]]);
});

Deno.test("ragged rows are padded", () => {
  const t = MCW.normalizeTable([[H("A"), H("B"), H("C")], [C("1")]]);
  assertEquals(t.rows, [["1", "", ""]]);
});

Deno.test("empty table", () => {
  assertEquals(MCW.normalizeTable([]), { caption: [], headers: [], rows: [] });
});

Deno.test("Markdown escapes pipes and keeps the caption", () => {
  const md = MCW.tableToMarkdown({ caption: ["Table 1"], headers: ["Use", "R-1"], rows: [["A|B", ""]] });
  assertEquals(md, "**Table 1**\n\n| Use | R-1 |\n| --- | --- |\n| A\\|B |   |");
});

Deno.test("CSV follows RFC 4180", () => {
  const csv = MCW.tableToCSV({ caption: [], headers: ["Use", "Note"], rows: [['Say "hi"', "a,b"], ["line\nbreak", "x"]] });
  assertEquals(csv, 'Use,Note\r\n"Say ""hi""","a,b"\r\n"line\nbreak",x\r\n');
});

Deno.test("TSV flattens tabs and newlines", () => {
  assertEquals(MCW.tableToTSV({ caption: [], headers: ["A", "B"], rows: [["1\t2", "3\n4"]] }), "A\tB\n1 2\t3 4");
});

Deno.test("cells a spreadsheet would turn into something else are found; plain numbers and words aren't", () => {
  for (const t of ["10-15", "10 - 15", "1/2", "3/4/2020", "2020-01-02", "05", "007", "2:1", "2E1", "(1)", "Mar 5", "5-Mar", "June 2020", "=A1", "@SUM(A1)", "+A1"]) assert(MCW.needsTextCell(t), t);
  for (const t of ["43,560", "0.5", "-5", "+10%", "35", "$1,200", "P", "—", "-", "", "R-1", "10–15 ft", "Marina", "May be permitted", "(a)", "100 feet"]) assert(!MCW.needsTextCell(t), t);
});

Deno.test("the copied table marks risky cells as text and leaves numbers as numbers", () => {
  const html = MCW.tableToHtml({ caption: ["Title"], headers: ["Use", "R-1"], rows: [["Side <yard>", "10-15"], ["Lot", "43,560"]] });
  assertEquals(html, '<table><tr><td>Title</td><td></td></tr><tr><th>Use</th><th>R-1</th></tr><tr><td>Side &lt;yard&gt;</td><td style="mso-number-format:\'\\@\'" data-sheets-value="{&quot;1&quot;:2,&quot;2&quot;:&quot;10-15&quot;}">10-15</td></tr><tr><td>Lot</td><td>43,560</td></tr></table>');
  assert(!MCW.tableToHtml({ caption: [], headers: ["", ""], rows: [["a", "b"]] }).includes("<th>"));
});

Deno.test("text marked for Google Sheets survives quotes and markup in the cell", () => {
  const html = MCW.tableToHtml({ caption: [], headers: [], rows: [['=IF(A1<2,"a&b")']] });
  const attr = /data-sheets-value="([^"]*)"/.exec(html)[1];
  assert(!/[<>]/.test(attr));
  const value = attr.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  assertEquals(JSON.parse(value), { 1: 2, 2: '=IF(A1<2,"a&b")' });
});

Deno.test("tab-separated cells that would run as formulas are defused too", () => {
  assertEquals(MCW.tableToTSV({ caption: [], headers: [], rows: [["=1+1", "@x", "-5", "—", "10-15"]] }), "'=1+1\t'@x\t-5\t—\t10-15");
});

Deno.test("a copied table starts with its title and key, one row each, as wide as the grid", () => {
  const t = { caption: ["Table 1, uses", "P = Permitted"], headers: ["Use", "R-1"], rows: [["Retail", "P"]] };
  assertEquals(MCW.tableToTSV(t), "Table 1, uses\t\nP = Permitted\t\nUse\tR-1\nRetail\tP");
  assertEquals(MCW.tableToCSV(t), '"Table 1, uses",\r\nP = Permitted,\r\nUse,R-1\r\nRetail,P\r\n');
});

Deno.test("jurisdictions drop 'Town of' and find the state", () => {
  assertEquals(MCW.splitJurisdiction("Town of East Greenbush, NY"), { place: "East Greenbush", state: "NY" });
  assertEquals(MCW.splitJurisdiction("Austin, TX"), { place: "Austin", state: "TX" });
  assertEquals(MCW.splitJurisdiction("Township of Lower Merion, PA"), { place: "Lower Merion Township", state: "PA" });
  assertEquals(MCW.splitJurisdiction("Bernalillo County, New Mexico"), { place: "Bernalillo County", state: "NM" });
  assertEquals(MCW.splitJurisdiction("Somewhere"), { place: "Somewhere", state: "" });
});

const austin = {
  jurisdiction: "Austin, TX", codeTitle: "Land Development Code", number: "§ 25-2-492",
  heading: "SITE DEVELOPMENT REGULATIONS", url: "https://library.municode.com/x", version: "AUG 27, 2026",
};

Deno.test("plain citation", () => {
  assertEquals(MCW.formatCitation(austin, "plain"), "Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS. https://library.municode.com/x");
  assertEquals(MCW.formatCitation(austin, "plain", { includeLink: false }), "Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS.");
});

Deno.test("Bluebook-style citation uses T10 state abbreviations and the code's year", () => {
  assertEquals(MCW.formatCitation(austin, "bluebook", { includeLink: false }), "Austin, Tex., Land Development Code § 25-2-492 (2026).");
  const eg = { jurisdiction: "Town of East Greenbush, NY", codeTitle: "Code", number: "§ 57-2", heading: "Scope", url: "" };
  // No version on the page: no year, rather than today's.
  assertEquals(MCW.formatCitation(eg, "bluebook"), "East Greenbush, N.Y., Code § 57-2.");
  assertEquals(MCW.formatCitation(eg, "bluebook", { quote: "Scope text" }), '"Scope text" East Greenbush, N.Y., Code § 57-2.');
});

Deno.test("bare section numbers are cited, also for pins saved before they were read", () => {
  const s = { jurisdiction: "Harbor Point, CA", codeTitle: "Municipal Code", number: "17.08.010", heading: "Definitions", version: "MAY 1, 2025" };
  const cite = "Harbor Point, Cal., Municipal Code § 17.08.010 (2025).";
  assertEquals(MCW.formatCitation(s, "bluebook"), cite);
  const old = { ...s, number: "", heading: "17.08.010 - Definitions" };
  assertEquals(MCW.formatCitation(old, "bluebook"), cite);
  assertEquals(MCW.formatCitation(old, "plain"), "Harbor Point, CA Municipal Code § 17.08.010, Definitions.");
});

Deno.test("a citation says what it had to leave out", () => {
  assertEquals(MCW.citationNote(austin, "bluebook"), "");
  assertEquals(MCW.citationNote({ ...austin, version: "" }, "bluebook"), "No code year found, so it's left out.");
  assertEquals(MCW.citationNote({ ...austin, version: "" }, "plain"), "");
  assertEquals(MCW.citationNote({ ...austin, number: "" }, "plain"), "No section number found in this heading.");
  assertEquals(MCW.citationNote({ ...austin, number: "", version: "" }, "bluebook"), "No section number found in this heading. No code year found, so it's left out.");
  assertEquals(MCW.citationNote({ ...austin, number: "", heading: "17.08.010 - Definitions" }, "plain"), "");
});

Deno.test("Sec. numbers become §", () => {
  assertEquals(MCW.sectionMark("Sec. 30-142"), "§ 30-142");
  assertEquals(MCW.sectionMark("30-142"), "§ 30-142");
  assertEquals(MCW.sectionMark("ARTICLE 2"), "ARTICLE 2");
});

Deno.test("Markdown citation with a quote", () => {
  assertEquals(MCW.formatCitation(austin, "markdown", { quote: "Minimum lot size" }),
    "> Minimum lot size\n>\n> [Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS](https://library.municode.com/x)");
});

Deno.test("quoted plain citation", () => {
  assertEquals(MCW.formatCitation(austin, "plain", { quote: "  Minimum \n lot ", includeLink: false }),
    '"Minimum lot" (Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS).');
});

const join = (runs, op) => runs.filter((r) => r.op === op).map((r) => r.text).join("|");
const rebuild = (runs, side) => runs.filter((r) => r.op === "eq" || r.op === side).map((r) => r.text).join("");

Deno.test("word diff finds changed words and rebuilds both sides", () => {
  const a = "The minimum front setback is 25 feet in R-1.";
  const b = "The minimum front setback is 20 feet in R-2.";
  const runs = MCW.diffWords(a, b);
  assertEquals(rebuild(runs, "del"), a);
  assertEquals(rebuild(runs, "add"), b);
  assertEquals(join(runs, "del"), "25|R-1.");
  assertEquals(join(runs, "add"), "20|R-2.");
  assertEquals(MCW.diffStats(runs), { added: 2, removed: 2, same: 7 });
});

Deno.test("word diff edge cases", () => {
  assertEquals(MCW.diffWords("", ""), []);
  assertEquals(MCW.diffWords("same text", "same text"), [{ op: "eq", text: "same text" }]);
  assertEquals(MCW.diffWords("", "new"), [{ op: "add", text: "new" }]);
  assertEquals(MCW.diffWords("old", ""), [{ op: "del", text: "old" }]);
});

Deno.test("word diff gives up past the edit limit instead of eating memory", () => {
  const a = Array.from({ length: 400 }, (_, i) => `a${i}`).join(" ");
  const b = Array.from({ length: 400 }, (_, i) => `b${i}`).join(" ");
  assertEquals(MCW.diffWords(a, b, 100), null);
});

Deno.test("word diff on long, similar sections", () => {
  const words = Array.from({ length: 5000 }, (_, i) => `w${i % 97}`);
  const a = words.join(" ");
  const changed = [...words];
  changed[1000] = "CHANGED";
  changed.splice(3000, 1);
  const runs = MCW.diffWords(a, changed.join(" "));
  assert(runs);
  assertEquals(rebuild(runs, "del"), a);
  assertEquals(rebuild(runs, "add"), changed.join(" "));
});

Deno.test("file names are safe", () => {
  assertEquals(MCW.safeFilename("Austin, TX", "§ 25-2-492", "table 1"), "Austin-TX_sec-25-2-492_table-1");
  assertEquals(MCW.safeFilename("", "/"), "table");
});

Deno.test("pins export as one Markdown document", () => {
  const md = MCW.pinsToMarkdown([{ ...austin, text: "First para.\n\nSecond para." }], "plain");
  assert(md.startsWith("# Pinned code sections\n\n## § 25-2-492 SITE DEVELOPMENT REGULATIONS\n"));
  assert(md.includes("*Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS.*"));
  assert(md.includes("Source: <https://library.municode.com/x>"));
  assert(md.endsWith("First para.\n\nSecond para.\n"));
});

Deno.test("eCode360 lists drawn as tables have no header and lose empty indent columns", () => {
  // East Greenbush § 57-6 district list and § 57-10 lot dimensions (live, 2026-11-24).
  const list = MCW.normalizeTable([[C("A-R"), C("Agriculture-Residential District")], [C("R-1"), C("Residential District")]]);
  assertEquals(list.headers, ["", ""]);
  assertEquals(list.rows, [["A-R", "Agriculture-Residential District"], ["R-1", "Residential District"]]);
  const dims = MCW.normalizeTable([
    [H("Minimum Lot Dimensions", { colspan: 3 })],
    [C(""), C("Area"), C("5 acres")],
    [C(""), C("Width (feet)"), C("400")],
    [C("Maximum lot coverage", { colspan: 2 }), C("10%")],
  ]);
  assertEquals(dims.caption, ["Minimum Lot Dimensions"]);
  assertEquals(dims.headers, ["", "", ""]);
  assertEquals(dims.rows, [["", "Area", "5 acres"], ["", "Width (feet)", "400"], ["Maximum lot coverage", "", "10%"]]);
});

Deno.test("CSV cells that would run as formulas are defused; numbers are not", () => {
  const csv = MCW.tableToCSV({ caption: [], headers: ["a", "b", "c", "d", "e", "f"], rows: [["=HYPERLINK(\"x\")", "@SUM(A1)", "+A1", "-5", "+10%", "-"]] });
  assertEquals(csv.split("\r\n")[1], `"'=HYPERLINK(""x"")",'@SUM(A1),'+A1,-5,+10%,-`);
});

Deno.test("only https links survive safeUrl", () => {
  assertEquals(MCW.safeUrl("https://ecode360.com/38968842"), "https://ecode360.com/38968842");
  assertEquals(MCW.safeUrl("javascript:alert(1)"), "");
  assertEquals(MCW.safeUrl("http://example.com/"), "");
  assertEquals(MCW.safeUrl(undefined), "");
  assert(!MCW.pinsToMarkdown([{ number: "1", heading: "x", url: "javascript:alert(1)", text: "t" }]).includes("javascript:"));
});

Deno.test("pins group by place and code, newest first", () => {
  const pins = [
    { id: "a", jurisdiction: "Austin, TX", codeTitle: "Land Development Code", pinnedAt: 1 },
    { id: "b", jurisdiction: "Scarsdale, NY", codeTitle: "Village Code", pinnedAt: 2 },
    { id: "c", jurisdiction: "Austin, TX", codeTitle: "Land Development Code", pinnedAt: 3 },
  ];
  const g = MCW.groupPins(pins);
  assertEquals(g.map((x) => x.jurisdiction), ["Austin, TX", "Scarsdale, NY"]);
  assertEquals(g[0].pins.map((p) => p.id), ["c", "a"]);
});

Deno.test("prose only drops the Markdown tables kept in section text", () => {
  const text = "(A) Setbacks are 25 feet.\n\n|   | LA | RR |\n| --- | --- | --- |\n| Width | 100 | 100 |\n\n(B) Height is 35 feet.";
  assertEquals(MCW.proseOnly(text), "(A) Setbacks are 25 feet.\n\n(B) Height is 35 feet.");
});

Deno.test("table size counts the table as copied", () => {
  assertEquals(MCW.tableSize({ headers: ["", "LA", "RR"], rows: [["a", "1", "2"]] }), "3 columns · 1 row");
});

Deno.test("rich text export escapes our own fields and keeps saved markup", () => {
  const pin = { number: "§ 1-2", heading: "Fences <b>", jurisdiction: "Austin, TX", codeTitle: "Code", url: "https://ecode360.com/1", html: "<p>Text</p>", text: "Text" };
  const html = MCW.pinsToHtml([pin], "plain");
  assert(html.includes("<h2>§ 1-2 Fences &lt;b&gt;</h2>"), html);
  assert(html.includes("<p>Text</p>"), html);
  assert(html.includes('<a href="https://ecode360.com/1">'), html);
  const text = MCW.pinsToText([pin], "plain");
  assert(text.startsWith("§ 1-2 Fences <b>\nAustin, TX Code § 1-2, Fences <b>."), text);
});

Deno.test("Find: case-insensitive phrase matches across line breaks, with snippets", () => {
  const text = "This section applies to a secondary apartment, also known as an accessory\n dwelling unit. An Accessory Dwelling may not be sold separately from the principal residence.";
  const r = MCW.findInText(text, "accessory  dwelling");
  assertEquals(r.count, 2);
  assertEquals(r.snippets[0].match, "accessory dwelling");
  assertEquals(r.snippets[1].match, "Accessory Dwelling");
  assert(r.snippets[0].before.startsWith("…") && r.snippets[0].before.endsWith("known as an "), r.snippets[0].before);
  assertEquals(MCW.findInText(text, "x").count, 0); // too short to search
  assertEquals(MCW.findInText(text, "nothing like this").count, 0);
});

Deno.test("Copy all says how current each section is, in every format", () => {
  const at = new Date(2026, 11, 23, 12).getTime();
  const dated = { number: "§ 1-2", heading: "Fences", jurisdiction: "Austin, TX", url: "https://ecode360.com/1", version: "OCT 14, 2026", pinnedAt: at, text: "T", html: "<p>T</p>" };
  const note = "Code version OCT 14, 2026 · pinned Dec 23, 2026";
  assertEquals(MCW.versionNote(dated), note);
  assertEquals(MCW.versionNote({ ...dated, version: "" }), "Code version not shown on the page · pinned Dec 23, 2026");
  assertEquals(MCW.versionNote({ version: "2026 S-96", pinnedAt: 0 }), "Code version 2026 S-96");
  for (const out of [MCW.pinsToText([dated]), MCW.pinsToHtml([dated]), MCW.pinsToMarkdown([dated])]) assert(out.includes(note), out);
});

Deno.test("tables keep their rows when Copy all is pasted as plain text", () => {
  const table = "| Use | R-1 |\n| --- | --- |\n| Retail | P |";
  const pin = { number: "§ 1-2", heading: "Uses", url: "https://ecode360.com/1", text: `Intro\n  text.\n\n${table}` };
  assert(MCW.pinsToText([pin]).includes(`Intro text.\n\n${table}\n`), MCW.pinsToText([pin]));
  assert(MCW.pinsToMarkdown([pin]).includes(`\n\n${table}\n`), MCW.pinsToMarkdown([pin]));
});

Deno.test("Find: setback, set back and set-back are the same word", () => {
  const text = "Setbacks: the unit shall be set back five feet. A set-back line. Mixed-use lots.";
  for (const q of ["setback", "set back", "set-back"]) assertEquals(MCW.findInText(text, q).count, 3, q);
  assertEquals(MCW.findInText(text, "mixed use").count, 1);
  assertEquals(MCW.findInText("the rear lot", "there").count, 0);
  assertEquals(MCW.findInText("R-1 and R 1", "R-1").count, 1); // a hyphen beside a digit stays as typed
});

Deno.test("Find: section numbers and punctuation are matched literally", () => {
  assertEquals(MCW.findInText("See § 25-2-1463(B)(2) and 25-2-1463.", "25-2-1463(B)").count, 1);
  assertEquals(MCW.findInText("a.b axb", "a.b").count, 1);
  assertEquals(MCW.findInText("one two three", "two", { max: 0 }).snippets.length, 0);
});

Deno.test("Headings: all caps become sentence case for display, codes like SF-2 stay", () => {
  assertEquals(MCW.displayHeading("SITE DEVELOPMENT REGULATIONS"), "Site development regulations");
  assertEquals(MCW.displayHeading("PERMITTED, CONDITIONAL, AND PROHIBITED USES"), "Permitted, conditional, and prohibited uses");
  assertEquals(MCW.displayHeading("SF-2 STANDARD LOT SINGLE-FAMILY RESIDENCE DISTRICT"), "SF-2 standard lot single-family residence district");
  assertEquals(MCW.displayHeading("Accessory dwelling units"), "Accessory dwelling units");
  assertEquals(MCW.displayHeading("Fences in the R-1 District"), "Fences in the R-1 District");
  assertEquals(MCW.displayHeading(""), "");
});

Deno.test("subsection markers are read from the start of a paragraph", () => {
  assertEquals(MCW.leadingMarkers("(B) The minimum front yard"), ["B"]);
  assertEquals(MCW.leadingMarkers("(B)(2) Have not more than"), ["B", "2"]);
  assertEquals(MCW.leadingMarkers("A. "), ["A"]);
  assertEquals(MCW.leadingMarkers("  12. Twelfth item"), ["12"]);
  assertEquals(MCW.leadingMarkers("The table in this section (A) shows"), []);
  assertEquals(MCW.leadingMarkers("1.5 acres minimum"), []);
  assertEquals(MCW.leadingMarkers("No. 4 rebar"), []);
});

Deno.test("subsection path follows the nesting of marker styles", () => {
  assertEquals(MCW.subsectionPath(["A", "B", "1", "2"]), ["B", "2"]);
  assertEquals(MCW.subsectionPath(["A", "1", "a", "B"]), ["B"]);
  assertEquals(MCW.subsectionPath(["A", "1", "a", "i", "ii"]), ["A", "1", "a", "ii"]);
  // "i" after "h" is the next letter, not a roman numeral.
  assertEquals(MCW.subsectionPath(["A", "1", "a", "b", "c", "d", "e", "f", "g", "h", "i"]), ["A", "1", "i"]);
  assertEquals(MCW.subsectionPath([]), []);
});

Deno.test("pinpoint keeps only what the start and end of a selection share", () => {
  assertEquals(MCW.pinpoint(["A", "B", "1", "2"]), "(B)(2)");
  assertEquals(MCW.pinpoint(["A", "B", "1"], ["A", "B", "1", "2", "3"]), "(B)");
  assertEquals(MCW.pinpoint(["A"], ["A", "B"]), "");
  assertEquals(MCW.pinpoint([]), "");
});

Deno.test("citations carry the subsection pinpoint in every style", () => {
  const s = { jurisdiction: "Austin, Texas", codeTitle: "Land Development Code", number: "§ 25-2-1463", heading: "SECONDARY APARTMENT REGULATIONS", url: "https://library.municode.com/x", version: "2026" };
  const opts = { quote: "have not more than 1,100 square feet", pinpoint: "(B)(2)", includeLink: false };
  assertEquals(MCW.formatCitation(s, "bluebook", opts), '"have not more than 1,100 square feet" Austin, Tex., Land Development Code § 25-2-1463(B)(2) (2026).');
  assertEquals(MCW.formatCitation(s, "plain", opts), '"have not more than 1,100 square feet" (Austin, TX Land Development Code § 25-2-1463(B)(2), SECONDARY APARTMENT REGULATIONS).');
  assertEquals(MCW.formatCitation(s, "markdown", { ...opts, includeLink: true }), "> have not more than 1,100 square feet\n>\n> [Austin, TX Land Development Code § 25-2-1463(B)(2), SECONDARY APARTMENT REGULATIONS](https://library.municode.com/x)");
  assertEquals(MCW.formatCitation(s, "bluebook", { includeLink: false }), "Austin, Tex., Land Development Code § 25-2-1463 (2026).");
});

const PINS = [
  { id: "a", platform: "municode", jurisdiction: "Austin, TX", codeTitle: "Land Development Code", version: "2026", number: "§ 25-2-1463", heading: "Secondary apartments", url: "https://library.municode.com/a", text: "A", html: "<p>A</p>", pinnedAt: 1 },
  { id: "b", platform: "municode", jurisdiction: "Austin, TX", codeTitle: "Land Development Code", version: "2026", number: "§ 25-2-492", heading: "Site development", url: "https://library.municode.com/b", text: "B", html: "", pinnedAt: 2 },
  { id: "c", platform: "ecode360", jurisdiction: "Albany, NY", codeTitle: "Code", version: "2025", number: "§ 375-1", heading: "Title", url: "https://ecode360.com/1", text: "C", html: "", pinnedAt: 3 },
];

Deno.test("Copy citations: one per line, by place, then in section order", () => {
  const order = PINS.map((p) => p.id);
  assertEquals(MCW.pinsToCitations(PINS, "bluebook", { includeLink: false }), [
    "Albany, N.Y., Code § 375-1 (2025).",
    "Austin, Tex., Land Development Code § 25-2-492 (2026).",
    "Austin, Tex., Land Development Code § 25-2-1463 (2026).",
  ].join("\n") + "\n");
  assertEquals(PINS.map((p) => p.id), order); // the pins themselves aren't reordered
  assert(MCW.pinsToCitations(PINS, "plain").includes("§ 375-1, Title. https://ecode360.com/1\n"));
  assert(MCW.pinsToCitations(PINS, "markdown").startsWith("- [Albany, NY Code § 375-1, Title](https://ecode360.com/1)\n- ["));
  assertEquals(MCW.pinsToCitations([], "plain"), "");
  // An older pin with its number still inside the heading sorts by that number.
  const old = { ...PINS[1], number: "", heading: "25-2-500 - Definitions" };
  assertEquals(MCW.pinsToCitations([PINS[0], old, PINS[1]], "bluebook", { includeLink: false }).match(/25-2-\d+/g), ["25-2-492", "25-2-500", "25-2-1463"]);
});

Deno.test("a backup reads back as the same pins", () => {
  assertEquals(MCW.parseBackup(MCW.pinsToBackup(PINS)), { pins: PINS, skipped: 0 });
});

Deno.test("a backup file is checked before anything in it is used", () => {
  const message = (json) => { try { MCW.parseBackup(json); return ""; } catch (e) { return e.message; } };
  for (const bad of ["", "not json", "null", "[]", '{"pins":[]}', '{"app":"easement","backupVersion":1}']) assert(message(bad).startsWith("That isn't an Easement backup."), bad);
  assert(message('{"app":"easement","backupVersion":2,"pins":[]}').includes("newer version"));
  const { pins, skipped } = MCW.parseBackup(JSON.stringify({ app: "easement", backupVersion: 1, pins: [
    null, { id: "x" }, { id: "x", url: "javascript:alert(1)" }, { url: "https://ecode360.com/1" },
    { id: "ok", url: "https://ecode360.com/2", number: 7, heading: "H", pinnedAt: "soon", surprise: "no" },
  ] }));
  assertEquals(skipped, 4);
  assertEquals(pins, [{ id: "ok", platform: "", jurisdiction: "", codeTitle: "", version: "", number: "", heading: "H", url: "https://ecode360.com/2", text: "", html: "", pinnedAt: 0 }]);
});

Deno.test("restoring says what happened", () => {
  assertEquals(MCW.restoreSummary({ added: 1, already: 0, skipped: 0 }), "Restored 1 pin.");
  assertEquals(MCW.restoreSummary({ added: 3, already: 1, skipped: 0 }), "Restored 3 pins. 1 was already here.");
  assertEquals(MCW.restoreSummary({ added: 0, already: 2, skipped: 1 }), "Nothing to restore. 2 were already here. 1 pin couldn't be read.");
  assertEquals(MCW.restoreSummary({ added: 0, already: 0, skipped: 0 }), "That backup has no pins in it.");
});

Deno.test("American Legal: place from the breadcrumb, or from the code's name in the address", () => {
  assertEquals(MCW.parseSectionLabel("§ 1-1-1 TITLE OF CODE."), { number: "§ 1-1-1", heading: "TITLE OF CODE" });
  assertEquals(MCW.amlegalPlace(["NM", "Albuquerque", "Albuquerque Code of Ordinances"], "albuquerque_nm"), "Albuquerque, NM");
  assertEquals(MCW.amlegalPlace([], "albuquerque_nm"), "Albuquerque, NM");
  assertEquals(MCW.amlegalPlace([], "san_marcos_tx"), "San Marcos, TX");
  assertEquals(MCW.amlegalPlace([], "albuqido"), "");
  assertEquals(MCW.siteName({ platform: "amlegal" }), "American Legal");
});
