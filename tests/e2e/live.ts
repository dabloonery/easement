// Drives the real extension on the fixture copies of Municode and eCode360 (see run.sh). Reports PASS/FAIL lines.
// deno-lint-ignore-file no-explicit-any
import { connect, extensionPage } from "./cdp.ts";

const PORT = 9223;
const MUNICODE = "https://library.municode.com/tx/austin/codes/land_development_code?nodeId=TIT25LADE_CH25-2ZO_SUBCHAPTER_CUSDERE_ART2PRUSDERE_DIV1RETA_S25-2-492SIDERE";
const ECODE = "https://ecode360.com/38968822";
const SHOTS = Deno.env.get("SHOTS") || ".";
const TMP = Deno.env.get("E2E_TMP")!;
const ext = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");

const results: string[] = [];
const check = (name: string, ok: boolean, why = "") => {
  const line = `${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${why}`}`;
  results.push(line);
  console.log(line);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const c = await connect(PORT);
let extId = "";
extId = (await c.send("Extensions.loadUnpacked", { path: ext })).id;

// Runs `press` (which should open a file picker) and hands the picker `path`.
async function pickFile(sessionId: string, path: string, press: () => Promise<unknown>) {
  await c.send("Page.enable", {}, sessionId);
  await c.send("Page.setInterceptFileChooserDialog", { enabled: true }, sessionId);
  const opened = new Promise<any>((res, rej) => {
    const t = setTimeout(() => rej(new Error("no file picker opened")), 5000);
    c.on((m) => { if (m.method === "Page.fileChooserOpened" && m.sessionId === sessionId) { clearTimeout(t); res(m.params); } });
  });
  await press();
  await c.send("DOM.setFileInputFiles", { files: [path], backendNodeId: (await opened).backendNodeId }, sessionId);
}

async function openPage(url: string, id = extId) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  await c.send("Page.enable", {}, sessionId);
  const { evaluate, page } = await extensionPage(c, sessionId, id);
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await c.send("Browser.grantPermissions", { origin: new URL(url).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await c.send("Page.navigate", { url }, sessionId);
  const until = async (expr: string, ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (await evaluate(expr)) return true; } catch { /* page still loading */ }
      await wait(300);
    }
    return false;
  };
  const shot = async (name: string) => {
    const { data } = await c.send("Page.captureScreenshot", { format: "png" }, sessionId);
    await Deno.writeFile(`${SHOTS}/${name}.png`, Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)));
  };
  // Real key presses (Enter needs its text to activate a button).
  const key = async (k: string, code: string, keyCode: number) => {
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: keyCode, ...(k === "Enter" ? { text: "\r" } : {}) }, sessionId);
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: keyCode }, sessionId);
    await wait(150);
  };
  const type = (text: string) => c.send("Input.insertText", { text }, sessionId);
  await c.send("Page.bringToFront", {}, sessionId);
  const moveMouse = (x: number, y: number) => c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId);
  return { evaluate, page, until, shot, key, type, moveMouse, sessionId };
}

// Helpers for the extension's world; sr() and press() come from extensionPage in cdp.ts.
const H = `
  const drawer = () => sr(document.querySelector('.mcw-drawer-host'));
  const bars = () => [...document.querySelectorAll('.mcw-bar-host')];
  const barFor = (num) => bars().find((b) => (b.closest('.chunk, .contentTitle')?.textContent || '').replace(/\u00a0/g, ' ').includes(num));
  const click = async (root, label) => { const b = [...root.querySelectorAll('button, a')].find((x) => x.textContent.trim().startsWith(label) || x.dataset.label === label || x.getAttribute('aria-label') === label); if (!b) throw new Error('no button ' + label); await press(b); return b; };
  const clip = () => navigator.clipboard.readText();
  const inDrawer = () => { const a = drawer()?.activeElement; return !!a && (!!a.closest('.mcw-drawer') || !!a.closest('dialog')); };
`;

// ---- Municode ------------------------------------------------------------------------------
{
  const p = await openPage(MUNICODE);
  check("Municode: section buttons appear", await p.until(`return document.querySelectorAll('.mcw-bar-host').length > 0`));
  check("Municode: table buttons appear", await p.until(`return document.querySelectorAll('.mcw-table-host').length >= 2`));
  check("Municode: drawer tab appears", await p.until(`${H} return !!drawer()?.querySelector('.mcw-tab')`));

  // Keyboard focus with no pins yet: focus must land inside the drawer (the Find box).
  await p.evaluate(`${H} drawer().querySelector('.mcw-tab').focus();`);
  await p.key("Enter", "Enter", 13);
  check("Drawer: opening it with no pins puts focus inside it", await p.until(`${H} return inDrawer()`, 3000),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  const emptyState = await p.evaluate(`${H} const e = drawer().querySelector('.mcw-empty'); return !e.hidden && e.querySelectorAll('.mcw-steps li').length === 3 && !drawer().querySelector('.db-intro');`);
  check("Drawer: first run is one empty state that shows the three controls", emptyState);
  await p.key("Escape", "Escape", 27);
  await p.until(`${H} return !drawer().querySelector('.mcw-root').classList.contains('is-open')`, 3000);

  const md = await p.evaluate(`${H}
    const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-492SIDERE'));
    await click(sr(host), 'More ways to copy this table');
    if (sr(host).querySelector('[role=menu]').hidden) throw new Error('menu did not open');
    if (sr(host).activeElement?.getAttribute('role') !== 'menuitem') throw new Error('focus not in menu');
    await click(sr(host), 'Copy as Markdown');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("Municode: site table copies as Markdown with headers", md.startsWith("|   | LA | RR | SF-1 | CH [12] |\n| --- |"), md.slice(0, 120));
  check("Municode: footnotes kept as [n]", md.includes("CH [12]"), md.slice(0, 400));
  check("Municode: table menu closes after a choice", await p.evaluate(`const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-492SIDERE')); return sr(host).querySelector('[role=menu]').hidden;`));

  const tsv = await p.evaluate(`${H}
    const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-491PECOPRUS'));
    await click(sr(host), 'Copy table');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  const lines = tsv.split("\n");
  const top = lines.findIndex((l: string) => l === "\tLA\tRR\tSF-1\tSF-2");
  check("Municode: use table copies with its title and key above the grid", top === 2 && /P = Permitted/.test(lines[1]) && lines[3].startsWith("RESIDENTIAL USES\t") && lines.length === 8, JSON.stringify(lines.slice(0, 4)));
  // Read the clipboard's HTML as another program gets it: Chrome may drop markup it doesn't know.
  const kept = await p.evaluate(`${H}
    const t = { caption: [], headers: ["Use", "R-1"], rows: [["Side yard", "10-15"], ["Lot", "43,560"]] };
    await MCW.copyRich(MCW.tableToHtml(t), MCW.tableToTSV(t));
    const [item] = await navigator.clipboard.read();
    return await (await item.getType('text/html')).text();`);
  check("Copy table: values like 10-15 are marked as text on the clipboard, numbers aren't", /mso-number-format:[^>]*>10-15</.test(kept) && /data-sheets-value="\{&quot;1&quot;:2,&quot;2&quot;:&quot;10-15&quot;\}"[^>]*>10-15</.test(kept) && (kept.match(/data-sheets-value/g) || []).length === 1 && /<td>43,560</.test(kept), kept);
  const size = await p.evaluate(`const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-491PECOPRUS')); return sr(host).querySelector('.mcw-size').textContent;`);
  check("Municode: table shows its size as copied", size === "5 columns · 5 rows", size);
  check("Municode: use table rows keep column count", lines.every((l: string) => l.split("\t").length === lines[0].split("\t").length), "ragged rows");

  const cite = await p.evaluate(`${H}
    await click(sr(barFor('§ 25-2-492')), 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  const receipt = await p.evaluate(`const r = sr(document.querySelector('.mcw-receipt-host'))?.querySelector('.mcw-receipt'); return r && !r.hidden ? r.querySelector('.mcw-receipt-text').textContent : '';`);
  check("Municode: Cite shows a receipt with exactly what was copied", receipt === cite, receipt);
  await p.key("Escape", "Escape", 27);
  check("Municode: Escape closes the receipt", await p.until(`return sr(document.querySelector('.mcw-receipt-host')).querySelector('.mcw-receipt').hidden`, 2000));
  check("Municode: citation names the city, code and section", cite.startsWith("Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS. https://library.municode.com/tx/austin/codes/land_development_code?nodeId="), cite);

  const pinpointCite = await p.evaluate(`${H}
    const s = [...document.querySelectorAll('.chunk')].find((c) => c.id.endsWith('S25-2-492SIDERE'));
    const para = [...s.querySelectorAll('p.content1')].find((p) => p.textContent.includes('front yard setback'));
    const r = document.createRange(); r.selectNodeContents(para);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    await click(sr(barFor('§ 25-2-492')), 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    getSelection().removeAllRanges();
    return clip();`);
  check("Municode: a quote's citation names its subsection", pinpointCite.includes("§ 25-2-492(B), SITE DEVELOPMENT"), pinpointCite);
  await p.key("Escape", "Escape", 27);

  await p.evaluate(`${H} await click(sr(barFor('§ 25-2-492')), 'Pin');`);
  check("Municode: pin shows in the drawer tab", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '1'`));
  check("Municode: Pin turns into a pressed Pinned toggle", await p.until(`${H} const b = sr(barFor('§ 25-2-492')).querySelector('[aria-pressed="true"]'); return !!b && b.textContent.trim() === 'Pinned'`));
  // Unpinning on the page can be undone right there, and brings back the same saved copy.
  const stored = `const saved = async () => JSON.stringify((await chrome.storage.local.get('pins')).pins.find((x) => x.number === '§ 25-2-492') || null);`;
  const undone = await p.evaluate(`${H} ${stored}
    const bar = sr(barFor('§ 25-2-492')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const before = await saved();
    await click(bar, 'Pinned'); await sleep(400);
    const gone = await saved();
    await click(bar, 'Undo'); await sleep(400);
    return { gone, same: before === await saved(), focus: bar.activeElement?.textContent.trim(), undoHidden: [...bar.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Undo').hidden };`);
  check("Municode: unpinning on the page offers Undo, which restores the saved copy", undone.gone === "null" && undone.same && undone.focus === "Pinned" && undone.undoHidden, JSON.stringify(undone));
  check("Municode: sections loaded later get buttons too", await p.until(`return !!barFor('§ 25-2-493')`.replace('return', `${H} return`)));
  await p.evaluate(`${H} await click(sr(barFor('§ 25-2-493')), 'Pin');`);
  await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '2'`);

  await p.evaluate(`${H} await press(drawer().querySelector('.mcw-tab'));`);
  check("Municode: drawer opens with two rows in one group", await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 2 && drawer().querySelectorAll('.mcw-group').length === 1`));
  const card = await p.evaluate(`${H}
    const rowEl = [...drawer().querySelectorAll('.mcw-row')].find((c) => c.textContent.includes('25-2-492'));
    await press(rowEl.querySelector('[data-ctl=toggle]'));
    await new Promise((r) => setTimeout(r, 300));
    return { juris: rowEl.closest('.mcw-group').querySelector('.mcw-group-place').textContent, expanded: rowEl.querySelector('[data-ctl=toggle]').getAttribute('aria-expanded'), tables: rowEl.querySelectorAll('.mcw-body table').length, bars: rowEl.querySelectorAll('.mcw-body .mcw-bar--table').length, version: rowEl.querySelector('.mcw-row-body > .db-meta')?.textContent, open: rowEl.querySelector('[data-ctl=open]')?.textContent };`);
  check("Municode: group header shows jurisdiction", card.juris === "Austin, TX", JSON.stringify(card));
  check("Municode: opening a row shows its actions", card.expanded === "true" && /^Open on Municode/.test(card.open || ""), JSON.stringify(card));
  check("Municode: saved copy renders its table with buttons", card.tables >= 1 && card.bars >= 1, JSON.stringify(card));
  check("Municode: version is picked up", /Code version .*20\d\d/.test(card.version || ""), JSON.stringify(card));
  await p.shot("municode-drawer");

  // Find: searches the sections loaded on this page and the pins, with Pin and Cite on each hit.
  const typeFind = async (q: string) => {
    await p.evaluate(`${H} const f = drawer().querySelector('.mcw-filter input'); f.focus(); f.select();`);
    await p.type(q);
    await wait(400);
  };
  await typeFind("front yard  setback");
  const found = await p.evaluate(`${H}
    const hits = [...drawer().querySelectorAll('.mcw-hit')];
    return { hits: hits.map((h) => h.querySelector('.mcw-num').textContent), marks: hits.filter((h) => h.querySelector('.mcw-snippet mark')).length,
      pinSnips: drawer().querySelectorAll('.mcw-row[data-id]:not(.mcw-hit) .mcw-snippet mark').length, lit: CSS.highlights.get('mcw-find')?.size || 0,
      pinsHead: !!drawer().querySelector('.mcw-find-head') };`);
  check("Find: lists matching sections on the page, with the line that matched", JSON.stringify(found.hits) === JSON.stringify(["§ 25-2-492", "§ 25-2-493"]) && found.marks === 2, JSON.stringify(found));
  check("Find: pins that match show the matching line too", found.pinSnips === 2 && found.pinsHead, JSON.stringify(found));
  check("Find: matches are marked on the page", found.lit >= 2, JSON.stringify(found));
  await typeFind("which uses are permitted");
  await p.evaluate(`${H} await press(drawer().querySelector('.mcw-hit [data-ctl=pin]'));`);
  check("Find: Pin on a hit pins that section", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '3' && drawer().querySelector('.mcw-hit [data-ctl=pin]').getAttribute('aria-pressed') === 'true'`, 4000));
  check("Find: focus stays on the hit's Pin button", await p.evaluate(`${H} return drawer().activeElement?.dataset.ctl === 'pin' && !!drawer().activeElement.closest('.mcw-hit')`),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  const hitCite = await p.evaluate(`${H} await press(drawer().querySelector('.mcw-hit [data-ctl=cite]')); await new Promise((r) => setTimeout(r, 300)); return await clip();`);
  check("Find: Cite on a hit copies that section's citation", hitCite.startsWith("Austin, TX Land Development Code § 25-2-491, PERMITTED"), hitCite);
  await p.evaluate(`${H} await press(drawer().querySelector('.mcw-hit [data-ctl=pin]'));`);
  check("Find: unpinning a hit leaves an Undo row under your pins", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '2' && drawer().querySelectorAll('.mcw-row--undo').length === 1`, 4000));
  await typeFind("no such words anywhere");
  check("Find: says when nothing matches", await p.evaluate(`${H} return !drawer().querySelector('.mcw-nomatch').hidden && drawer().querySelectorAll('.mcw-hit').length === 0`));
  await p.evaluate(`${H} drawer().querySelector('.mcw-filter input').focus();`);
  await p.key("Escape", "Escape", 27);
  check("Find: Escape clears it first and keeps the drawer open", await p.evaluate(`${H} return drawer().querySelector('.mcw-filter input').value === '' && drawer().querySelector('.mcw-root').classList.contains('is-open') && !CSS.highlights.get('mcw-find') && drawer().querySelectorAll('.mcw-row[data-id]:not(.mcw-row--undo)').length === 2`));

  // The site's own scripts: they can see that Easement is there, but not what's in it, and can't press anything.
  const spied = await p.page(`return [...document.querySelectorAll('.mcw-host')].filter((h) => h.shadowRoot).length + ' of ' + document.querySelectorAll('.mcw-host').length;`);
  check("Page scripts can't open any of Easement's shadow roots", /^0 of [1-9]/.test(spied), spied);
  const faked = await p.evaluate(`${H}
    const tries = [drawer().querySelector('[aria-label="Close pins"]'), drawer().querySelector('[aria-label="Settings"]'), drawer().querySelector('.mcw-row [data-ctl=toggle]'),
      sr(barFor('§ 25-2-491')).querySelector('button')];
    const state = () => [drawer().querySelector('.mcw-root').classList.contains('is-open'), !!drawer().querySelector('dialog[open]'), drawer().querySelectorAll('[aria-expanded=true]').length, drawer().querySelector('.mcw-tab-count').textContent].join();
    const before = state();
    for (const b of tries) { b.click(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }
    await new Promise((r) => setTimeout(r, 500));
    return before + ' -> ' + state();`);
  check("Clicks and keys made by a script do nothing", faked.split(" -> ")[0] === faked.split(" -> ")[1], faked);

  // Copying and downloading go through the page's document, so nothing may be left there for a script to pick up.
  await p.page(`
    window.seen = [];
    const note = (n) => { if (n.nodeType === 1) window.seen.push(n.tagName + ' ' + (n.value || n.href || '')); };
    new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach(note))).observe(document, { childList: true, subtree: true });
    for (const t of ['copy', 'click']) addEventListener(t, (e) => window.seen.push(t + ' ' + e.composedPath()[0].tagName + ' ' + getSelection()), true);`);
  const fallback = await p.evaluate(`${H}
    const real = navigator.clipboard.writeText;
    navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
    const ok = await MCW.copyText('pinned words');
    navigator.clipboard.writeText = real;
    MCW.download('pins.md', 'pinned words', 'text/markdown');
    await new Promise((r) => setTimeout(r, 200));
    return ok + ' ' + await clip();`);
  check("Copy still works when the page blocks the clipboard", fallback === "true pinned words", fallback);
  const seen = await p.page(`return JSON.stringify(window.seen);`);
  check("Copy and Download put nothing in the page", !/pinned words|TEXTAREA|blob:/.test(seen), seen);

  const safe = await p.evaluate(`${H} return [...drawer().querySelectorAll('.mcw-body *')].every((e) => [...e.attributes].every((a) => a.name === 'colspan' || a.name === 'rowspan' || (a.name === 'class' && a.value === 'mcw-short') || e.closest('.mcw-bar--table')));`);
  check("Municode: saved markup has no attributes besides spans and our own class for short cells", safe);
}

// ---- eCode360 ----------------------------------------------------------------------------------
{
  const p = await openPage(ECODE);
  check("eCode360: section buttons appear", await p.until(`return document.querySelectorAll('.mcw-bar-host').length >= 3`));
  check("Drawer: open state is per tab, so a new tab starts closed", await p.until(`${H} return !!drawer() && !drawer().querySelector('.mcw-root').classList.contains('is-open')`, 3000));
  await p.until(`return document.querySelector('[id="38968864"] .mcw-bar-host')`, 5000);
  await new Promise((r) => setTimeout(r, 800));
  const placed = await p.evaluate(`return [...document.querySelectorAll('.mcw-bar-host')].map((b) => b.closest('.contentTitle').id + '>' + b.parentElement.className)`);
  check("eCode360: one bar per section, on the title in the text", JSON.stringify(placed) === JSON.stringify(["38968822>titleHeading", "38968842>titleHeading", "38968864>titleHeading"]), JSON.stringify(placed));
  const tbl = await p.evaluate(`${H}
    const hosts = document.querySelectorAll('[id="38968864_content"] .mcw-table-host');
    if (hosts.length !== 1) return 'table bars: ' + hosts.length;
    await click(sr(hosts[0]), 'Copy table');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: lists get no table bar; header-less tables copy as data under their title", tbl === "Minimum Lot Dimensions\t\t\n\tArea\t5 acres\n\tWidth (feet)\t400\nMaximum lot coverage\t\t10%", JSON.stringify(tbl));
  const cite = await p.evaluate(`${H}
    await click(sr(barFor('§ 57-2')), 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: citation", cite === "East Greenbush, NY Code § 57-2, Scope. https://ecode360.com/38968842", cite);
  const restyled = await p.evaluate(`
    const r = sr(document.querySelector('.mcw-receipt-host'));
    await press([...r.querySelectorAll('.mcw-receipt-styles button')].find((b) => b.textContent === 'Bluebook-style'));
    await new Promise((res) => setTimeout(res, 300));
    const text = await navigator.clipboard.readText();
    const shown = r.querySelector('.mcw-receipt-text').textContent;
    const note = r.querySelector('.mcw-receipt-note');
    const noted = note?.hidden === false && note.textContent;
    await press([...r.querySelectorAll('.mcw-receipt-styles button')].find((b) => b.textContent === 'Plain'));
    await new Promise((res) => setTimeout(res, 300));
    return { text, shown, noted, after: note?.hidden };`);
  check("eCode360: changing the style in the receipt copies again", restyled.text === "East Greenbush, N.Y., Code § 57-2. https://ecode360.com/38968842" && restyled.shown === restyled.text, JSON.stringify(restyled));

  await p.evaluate(`const r = sr(document.querySelector('.mcw-receipt-host')); await press([...r.querySelectorAll('.mcw-receipt-styles button')].find((b) => b.textContent === 'Bluebook-style'));`);
  await p.shot("receipt-note");
  await p.evaluate(`const r = sr(document.querySelector('.mcw-receipt-host')); await press([...r.querySelectorAll('.mcw-receipt-styles button')].find((b) => b.textContent === 'Plain'));`);
  check("eCode360: the receipt says the year was left out, only for the style that has one", restyled.noted === "No code year found, so it's left out." && restyled.after === true, JSON.stringify(restyled));

  await p.evaluate(`${H} await click(sr(barFor('§ 57-2')), 'Pin');`);
  check("eCode360: pins from another site add up", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '3'`));

  const text = await p.evaluate(`${H}
    const s = document.getElementById('38968842_content');
    const r = document.createRange(); r.selectNodeContents(s.querySelector('.para'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    await click(sr(barFor('§ 57-2')), 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: Cite quotes the selected text", text.startsWith('"The scope of this chapter is regulated generally by Town Law'), text);
  check("eCode360: lead-in text above the list has no subsection", text.includes("Code § 57-2,") || text.includes("Code § 57-2 ("), text);
  const listCite = await p.evaluate(`${H}
    const item = document.getElementById('38968844').querySelector('.litem_content .para');
    const r = document.createRange(); r.selectNodeContents(item);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    await click(sr(barFor('§ 57-2')), 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: a quote from list item B. cites § 57-2(B)", listCite.includes("§ 57-2(B)"), listCite);

  // Right-click "Copy with citation": no click on the page and no clipboard permission granted to the
  // test, so this only passes if the extension itself may write to the clipboard.
  await c.send("Browser.resetPermissions", {});
  const targets = (await c.send("Target.getTargets")).targetInfos;
  const sw = targets.find((t: any) => t.type === "service_worker" && t.url.includes(extId));
  const swSession = (await c.send("Target.attachToTarget", { targetId: sw.targetId, flatten: true })).sessionId;
  await p.evaluate(`${H} drawer().querySelector('.mcw-live').textContent = '';`);
  await c.send("Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
    const [t] = await chrome.tabs.query({ url: "https://ecode360.com/*" });
    await chrome.tabs.sendMessage(t.id, { type: "citeSelection" }).catch(() => {});
  })()` }, swSession);
  check("eCode360: right-click citation copies without a click on the page",
    await p.until(`${H} return drawer().querySelector('.mcw-live').textContent === 'Quote and citation copied.'`, 4000),
    await p.evaluate(`${H} return drawer().querySelector('.mcw-live').textContent`));

  // A failure is shown on screen too, not only read out: right-click citation with nothing selected.
  await p.evaluate(`getSelection().removeAllRanges(); return true;`);
  await c.send("Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
    const [t] = await chrome.tabs.query({ url: "https://ecode360.com/*" });
    await chrome.tabs.sendMessage(t.id, { type: "citeSelection" }).catch(() => {});
  })()` }, swSession);
  check("Failures show on screen, not only to screen readers",
    await p.until(`${H} const n = drawer().querySelector('.mcw-notice'); return !n.hidden && n.getBoundingClientRect().height > 0 && n.textContent.includes('Select text inside a code section')`, 4000),
    await p.evaluate(`${H} return drawer().querySelector('.mcw-notice')?.outerHTML?.slice(0, 160)`));
  await p.evaluate(`${H} await press(drawer().querySelector('.mcw-notice-close')); return true;`);

  await c.send("Browser.grantPermissions", { origin: "https://ecode360.com", permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  check("eCode360: bundled fonts load", await p.until(`const f = await document.fonts.load('16px "MCW Archivo"'); return f.length > 0 && f[0].status === 'loaded'`, 5000));

  // Compare the two Municode sections... and switch the diff on.
  await p.evaluate(`${H} await press(drawer().querySelector('.mcw-tab'));`);
  await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 3 && drawer().querySelectorAll('.mcw-group').length === 2`);
  check("Drawer: no compare checkboxes until Compare is pressed", await p.evaluate(`${H} return drawer().querySelectorAll('[data-ctl=pick]').length === 0`));
  const cmp = await p.evaluate(`${H}
    await click(drawer(), 'Compare');
    await new Promise((r) => setTimeout(r, 100));
    const bar = drawer().querySelector('.mcw-pickbar');
    const boxes = [...drawer().querySelectorAll('.mcw-row')].filter((c) => /25-2-49[23]/.test(c.textContent)).map((c) => c.querySelector('[data-ctl=pick]'));
    await press(boxes[0]);
    const one = bar.textContent;
    await press(boxes[1]);
    await new Promise((r) => setTimeout(r, 100));
    await press(bar.querySelector('.db-btn--primary'));
    const dlg = drawer().querySelector('dialog[open]');
    const before = dlg ? dlg.querySelectorAll('.mcw-col').length : 0;
    await press(dlg.querySelector('.mcw-compare-bar input'));
    await new Promise((r) => setTimeout(r, 300));
    return { one, before, marks: dlg.querySelectorAll('ins, del').length, pipes: [...dlg.querySelectorAll('ins, del')].some((x) => x.textContent.includes('|')),
      tables: dlg.querySelectorAll('.mcw-tnote').length, note: dlg.querySelector('.mcw-compare-bar .db-meta').textContent };`);
  check("Compare: pick mode counts the picks", /1 of 2/.test(cmp.one), JSON.stringify(cmp));
  check("Compare: two columns side by side", cmp.before === 2, JSON.stringify(cmp));
  check("Compare: differences are marked", cmp.marks > 0 && /only on the left/.test(cmp.note), JSON.stringify(cmp));
  check("Compare: tables are shown as tables, not diffed as pipes", !cmp.pipes && cmp.tables >= 1, JSON.stringify(cmp));
  await p.shot("compare");
  await p.evaluate(`${H} drawer().querySelector('dialog[open]').close(); await click(drawer(), 'Cancel'); await click(drawer(), 'Settings');`);
  await wait(300);
  await p.shot("settings");
  check("Settings: opens from the drawer", await p.evaluate(`${H} return !!drawer().querySelector('dialog[open] .mcw-preview')`));

  // Changing a setting rebuilds the cards; closing the dialog must still leave focus in the drawer.
  await p.evaluate(`${H} drawer().querySelector('dialog[open]')?.close(); drawer().querySelector('.mcw-row [data-ctl=quickcite]').focus(); await click(drawer(), 'Settings'); return true;`);
  await wait(200);
  await p.evaluate(`${H} await press([...drawer().querySelectorAll('dialog[open] input[type=radio]')].find((i) => i.value === 'bluebook').closest('label')); return true;`);
  await wait(300);
  await p.key("Escape", "Escape", 27);
  check("Drawer: focus comes back after closing Settings", await p.until(`${H} return !drawer().querySelector('dialog[open]') && inDrawer()`, 3000),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await p.evaluate(`${H} await click(drawer(), 'Settings'); await new Promise((r) => setTimeout(r, 200)); await press([...drawer().querySelectorAll('dialog[open] input[type=radio]')].find((i) => i.value === 'plain').closest('label')); drawer().querySelector('dialog[open]').close(); return true;`);

  // Removing a pin from the keyboard leaves an Undo row with focus on it; Undo brings the pin back.
  const removeOne = async () => {
    await p.evaluate(`${H} const t = drawer().querySelector('.mcw-row [data-ctl=toggle]'); if (t.getAttribute('aria-expanded') !== 'true') await press(t); await new Promise((r) => setTimeout(r, 100)); drawer().querySelector('.mcw-row [data-ctl="remove"]').focus(); return true;`);
    await p.key("Enter", "Enter", 13);
  };
  await removeOne();
  check("Drawer: removing a pin leaves Undo, with focus on it", await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]:not(.mcw-row--undo)').length === 2 && drawer().activeElement?.dataset.ctl === 'undo'`, 4000),
    await p.evaluate(`${H} return drawer().querySelectorAll('.mcw-row').length + ' ' + String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await p.key("Enter", "Enter", 13);
  check("Drawer: Undo brings the pin back, with focus on its row", await p.until(`${H} return drawer().querySelectorAll('.mcw-row--undo').length === 0 && drawer().querySelectorAll('.mcw-row[data-id]').length === 3 && drawer().activeElement?.dataset.ctl === 'toggle'`, 4000),
    await p.evaluate(`${H} return drawer().querySelectorAll('.mcw-row').length + ' ' + String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await removeOne();
  await p.until(`${H} return drawer().activeElement?.dataset.ctl === 'undo'`, 3000);
  await p.moveMouse(10, 10); // Undo waits while the pointer is on it
  await p.evaluate(`${H} drawer().activeElement.blur(); return true;`);
  check("Drawer: without Undo the removal sticks after 8 seconds", await p.until(`${H} return drawer().querySelectorAll('.mcw-row--undo').length === 0 && drawer().querySelectorAll('.mcw-row[data-id]').length === 2`, 12000));
  await p.shot("drawer-rows");

  // One-column "tables" (eCode360 boxes captions and pictures this way) are text, in the saved copy too.
  await p.evaluate(`${H} await click(sr(barFor('§ 57-3')), 'Pin');`);
  await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 3`, 4000);
  const boxed = await p.evaluate(`${H}
    const rowEl = [...drawer().querySelectorAll('.mcw-row')].find((r) => r.textContent.includes('57-3'));
    await press(rowEl.querySelector('[data-ctl=toggle]'));
    await new Promise((r) => setTimeout(r, 200));
    const { pins } = await chrome.storage.local.get('pins');
    const { text, html } = pins.find((x) => x.number.includes('57-3'));
    const said = (t) => t.split('[Picture not saved]').length - 1;
    const pictures = [said(text), said(html), said(rowEl.textContent), MCW.findInText(MCW.readableText(document.getElementById('38968864_content')), 'picture').count].join();
    return { bars: rowEl.querySelectorAll('.mcw-body .mcw-bar--table').length, prose: text.includes('One-column list\\n\\nSecond item'), pictures, grids: (text.match(/^\\| ---/gm) || []).length, text };`);
  check("Pins: a one-column table is saved as plain text", boxed.prose && boxed.grids === 1, JSON.stringify(boxed));
  check("Pins: a picture leaves a note where it was, an icon doesn't, and Find on the page ignores it", boxed.pictures === "1,1,1,0", JSON.stringify(boxed));
  check("Drawer: only real tables get Copy table, as on the page", boxed.bars === 1, JSON.stringify(boxed));
  await p.evaluate(`${H} await click(sr(barFor('§ 57-3')), 'Pinned');`);
  await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 2`, 4000);

  const cites = await p.evaluate(`${H} await click(drawer().querySelector('.mcw-foot'), 'Copy citations'); await new Promise((r) => setTimeout(r, 300)); return clip();`);
  const saved = async () => (await c.send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `chrome.storage.local.get("pins").then((g) => g.pins)` }, swSession)).result.value;
  const before = await saved();
  check("Copy citations: one line per pin, with the link", cites.trim().split("\n").length === before.length && before.every((pin: any) => cites.includes(pin.url)) && !cites.includes("\n\n"), JSON.stringify(cites));

  // Backup: download it, clear the pins, restore the file.
  await c.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: TMP });
  await p.evaluate(`${H} await click(drawer(), 'Settings'); await click(drawer().querySelector('dialog[open]'), 'Download backup');`);
  const file = `${TMP}/easement-backup-${new Date().toISOString().slice(0, 10)}.json`;
  let backup: any = null;
  for (let i = 0; i < 20 && !backup; i += 1) { await wait(200); try { backup = JSON.parse(await Deno.readTextFile(file)); } catch { /* not written yet */ } }
  check("Backup: downloads one file with every pin", JSON.stringify(backup?.pins) === JSON.stringify(before), JSON.stringify(backup).slice(0, 200));
  // Markup in the file that Easement would never have saved must not come back in.
  const goodHtml = backup.pins[0].html;
  backup.pins[0].html += `<img src="x" onerror="alert(1)"><script>alert(1)</` + `script><p onclick="alert(1)">extra</p>`;
  await Deno.writeTextFile(`${TMP}/edited.json`, JSON.stringify(backup));
  await Deno.writeTextFile(`${TMP}/other.json`, `{"hello":1}`);
  await p.evaluate(`${H} const d = drawer().querySelector('dialog[open]'); await click(d, 'Clear pins'); await click(d, 'Press again to clear');`);
  await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 0`, 4000);
  const restore = (path: string) => pickFile(p.sessionId, path, () => p.evaluate(`${H} await click(drawer().querySelector('dialog[open]'), 'Restore a backup');`));
  const says = (text: string) => p.until(`${H} return drawer().querySelector('dialog[open]').textContent.includes(${JSON.stringify(text)})`, 4000);
  await restore(`${TMP}/other.json`);
  check("Backup: another file is turned down, with a reason", await says("That isn't an Easement backup.") && (await saved()).length === 0);
  await restore(`${TMP}/edited.json`);
  check("Backup: restoring brings the pins back", await says("Restored 2 pins.") && await p.until(`${H} return drawer().querySelectorAll('.mcw-row[data-id]').length === 2`, 4000));
  const after = await saved();
  check("Backup: restored markup is sanitized", after[0].html === `${goodHtml}<p>extra</p>`, after[0].html.slice(-200));
  const rest = (pins: any[]) => JSON.stringify(pins.map((x) => Object.entries({ ...x, html: "" }).sort()));
  check("Backup: everything else about a pin comes back the same", rest(after) === rest(before), rest(after).slice(0, 300));
  await p.shot("settings-backup");
  await p.evaluate(`${H} drawer().querySelector('dialog[open]').close();`);
}

// ---- Popup ------------------------------------------------------------------------------------
{
  const id = extId;
  check("Popup: extension id found", !!id);
  if (id) {
    const { targetId } = await c.send("Target.createTarget", { url: `chrome-extension://${id}/popup/popup.html` });
    const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
    await c.send("Emulation.setDeviceMetricsOverride", { width: 340, height: 600, deviceScaleFactor: 1, mobile: false }, sessionId);
    await wait(1200);
    const r = await c.send("Runtime.evaluate", { expression: `document.querySelector('#pin-count').textContent + ' | ' + !document.querySelector('#off-site').hidden`, returnByValue: true }, sessionId);
    check("Popup: shows the pin count and the off-site note", r.result.value === "2 pinned | true", r.result.value);
    const recent = (await c.send("Runtime.evaluate", { expression: `document.querySelectorAll('#recent-list li').length + ' ' + !!document.querySelector('#recent-list button[aria-label^="Copy citation for"]') + ' ' + !document.querySelector('#copy-all').hidden`, returnByValue: true }, sessionId)).result.value;
    check("Popup: lists recent pins with Cite, and Copy all", recent === "2 true true", recent);
    const shape = (await c.send("Runtime.evaluate", { expression: `document.querySelector('#help-shape').href + ' ' + document.querySelector('.pop-help').textContent`, returnByValue: true }, sessionId)).result.value;
    check("Popup: Help shape Easement is an email link, with the address written out", shape.startsWith("mailto:hello@dabloonery.com?") && shape.endsWith("hello@dabloonery.com"), shape);
    const main = await c.send("Page.captureScreenshot", { format: "png" }, sessionId);
    await Deno.writeFile(`${SHOTS}/popup-main.png`, Uint8Array.from(atob(main.data), (ch) => ch.charCodeAt(0)));
    // Settings is a view in the popup itself, so Chrome grows the popup to fit (up to 600 px).
    await c.send("Runtime.evaluate", { expression: `document.querySelector('#open-settings').focus(); document.querySelector('#open-settings').click()`, userGesture: true }, sessionId);
    await wait(300);
    const v = (await c.send("Runtime.evaluate", { expression: `JSON.stringify({ dialogs: document.querySelectorAll('dialog').length, shown: !document.querySelector('#settings').hidden, main: !document.querySelector('.pop').hidden, focus: document.activeElement.id, preview: !!document.querySelector('#settings .mcw-preview') })`, returnByValue: true }, sessionId)).result.value;
    check("Popup: Settings opens in place, with focus on its heading", v === JSON.stringify({ dialogs: 0, shown: true, main: false, focus: "settings-title", preview: true }), v);
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, sessionId);
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, sessionId);
    await wait(200);
    const back = (await c.send("Runtime.evaluate", { expression: `document.querySelector('#settings').hidden + ' ' + document.activeElement.id`, returnByValue: true }, sessionId)).result.value;
    check("Popup: Escape goes back, with focus on the Settings button", back === "true open-settings", back);
    await c.send("Runtime.evaluate", { expression: `document.querySelector('#open-settings').click(); [...document.querySelectorAll('#settings button')].find((b) => b.textContent === 'About Easement').click()`, userGesture: true }, sessionId);
    await wait(300);
    const about = (await c.send("Runtime.evaluate", { expression: `!document.querySelector('#about').hidden && [...document.querySelectorAll('#about a')].some((a) => a.href.includes('github.com/dabloonery/easement/issues'))`, returnByValue: true }, sessionId)).result.value;
    check("Popup: About opens from Settings, with a feedback link", about === true, String(about));
    await wait(300);
    const { data } = await c.send("Page.captureScreenshot", { format: "png" }, sessionId);
    await Deno.writeFile(`${SHOTS}/popup-about.png`, Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)));

    // Restore from the popup happens in a tab, at #backup, so the file picker can't close it.
    const tab = await c.send("Target.createTarget", { url: `chrome-extension://${id}/popup/popup.html#backup` });
    const tabSession = (await c.send("Target.attachToTarget", { targetId: tab.targetId, flatten: true })).sessionId;
    await wait(1200);
    const run = async (expression: string) => (await c.send("Runtime.evaluate", { expression, returnByValue: true, userGesture: true }, tabSession)).result.value;
    check("Popup: #backup opens on the Restore button", await run(`document.activeElement.textContent`) === "Restore a backup");
    await pickFile(tabSession, `${TMP}/edited.json`, () => run(`document.activeElement.click()`));
    await wait(600);
    const again = await run(`document.querySelector('#settings').textContent`);
    check("Popup: restoring again never doubles or replaces a pin", again.includes("Nothing to restore. 2 were already here."), again.slice(-400));
    const inTab = await c.send("Page.captureScreenshot", { format: "png" }, tabSession);
    await Deno.writeFile(`${SHOTS}/popup-backup.png`, Uint8Array.from(atob(inTab.data), (ch) => ch.charCodeAt(0)));
  }
}

// ---- American Legal (opt-in) ------------------------------------------------------------------
// Easement must stay off on American Legal until the person allows it, then start on tabs already open.
{
  const AMLEGAL = "https://codelibrary.amlegal.com/codes/albuquerque/latest/albuquerque_nm/0-0-0-109097";
  const p = await openPage(AMLEGAL);
  // Easement isn't running here, so these checks run in the page's own world.
  for (let i = 0; i < 40 && (await p.page(`return document.readyState`).catch(() => "")) !== "complete"; i++) await wait(250);
  await wait(1500);
  check("American Legal: off until the person turns it on", await p.page(`return !document.querySelector('.mcw-host')`));
  const targets = (await c.send("Target.getTargets")).targetInfos;
  const sw = targets.find((t: any) => t.type === "service_worker" && t.url.includes(extId));
  const swSession = (await c.send("Target.attachToTarget", { targetId: sw.targetId, flatten: true })).sessionId;
  const inSw = async (expr: string) => (await c.send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => { ${expr} })()` }, swSession)).result.value;
  const before = await inSw(`return JSON.stringify({ allowed: await chrome.permissions.contains({ origins: ["https://codelibrary.amlegal.com/*"] }), scripts: (await chrome.scripting.getRegisteredContentScripts()).length })`);
  check("American Legal: not allowed and no scripts registered at install", before === JSON.stringify({ allowed: false, scripts: 0 }), before);
  // Allowing the site takes a click in Chrome's own prompt, which a test can't make. So a second copy of the
  // extension is loaded with the site already allowed: it must register its scripts and run there, with
  // nothing in its manifest's content_scripts for American Legal.
  const copy = await Deno.makeTempDir();
  for (const name of ["manifest.json", "background.js", "lib", "content", "popup", "styles", "fonts", "icons"]) {
    await new Deno.Command("cp", { args: ["-r", `${ext}/${name}`, copy] }).output();
  }
  const m = JSON.parse(await Deno.readTextFile(`${copy}/manifest.json`));
  m.host_permissions.push(...m.optional_host_permissions);
  await Deno.writeTextFile(`${copy}/manifest.json`, JSON.stringify(m));
  const allowedId = (await c.send("Extensions.loadUnpacked", { path: copy })).id;
  await wait(1500);
  const sw2 = (await c.send("Target.getTargets")).targetInfos.find((t: any) => t.type === "service_worker" && t.url.includes(allowedId));
  const sw2Session = (await c.send("Target.attachToTarget", { targetId: sw2.targetId, flatten: true })).sessionId;
  const ids = (await c.send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `chrome.scripting.getRegisteredContentScripts().then((s) => s.map((x) => x.id).join())` }, sw2Session)).result.value;
  check("American Legal: once allowed, its scripts are registered", ids === "site-amlegal", ids);
  const q = await openPage(AMLEGAL, allowedId);
  check("American Legal: once allowed, Pin and Cite appear on each section, not the chapter",
    await q.until(`return document.querySelectorAll('.mcw-bar-host').length === 3`, 8000),
    String(await q.page(`return document.querySelectorAll('.mcw-bar-host').length`)));
  const AL = `const alBar = (num) => [...document.querySelectorAll('.mcw-bar-host')].find((b) => b.closest('.jsx-parser').textContent.replace(/\\s+/g, ' ').includes(num));`;
  const alCite = await q.evaluate(`${H} ${AL} await click(sr(alBar('§ 1-1-1 ')), 'Cite'); await new Promise((r) => setTimeout(r, 300)); return clip();`);
  check("American Legal: citation names the city, code, section and link",
    alCite === "Albuquerque, NM Albuquerque Code of Ordinances § 1-1-1, TITLE OF CODE. https://codelibrary.amlegal.com/codes/albuquerque/latest/albuquerque_nm/0-0-0-109097", alCite);
  await q.key("Escape", "Escape", 27);
  const alPin = await q.evaluate(`${H} ${AL} await click(sr(alBar('§ 1-1-18 ')), 'Pin'); await new Promise((r) => setTimeout(r, 600));
    const got = await chrome.storage.local.get('pins');
    const pin = (got.pins || []).find((p) => p.number === '§ 1-1-18');
    return pin ? JSON.stringify({ version: pin.version, platform: pin.platform, history: pin.text.includes('(Ord. 40-1975'), extras: /Share|Download|Bookmark|Annotations/.test(pin.text) || pin.text.includes("§ 1-1-18") }) : 'no pin';`);
  check("American Legal: a pin keeps the text and history note, without the page's menus or heading",
    alPin === JSON.stringify({ version: "2026 S-96", platform: "amlegal", history: true, extras: false }), alPin);

  await q.shot("amlegal");

  const IDO = "https://codelibrary.amlegal.com/codes/albuquerque/latest/albuqido/0-0-0-17752";
  const r = await openPage(IDO, allowedId);
  check("American Legal: one Copy table button per table (the header copy is skipped)",
    await r.until(`return document.querySelectorAll('.mcw-table-host').length === 1`, 8000),
    String(await r.page(`return document.querySelectorAll('.mcw-table-host').length`)));
  await r.shot("amlegal-ido");
  const idoTsv = await r.evaluate(`${H} await click(sr(document.querySelector('.mcw-table-host')), 'Copy table'); await new Promise((r) => setTimeout(r, 300)); return clip();`);
  const idoLines = idoTsv.split("\n");
  check("American Legal: IDO table copies with its title, header row and even columns",
    idoLines[0].startsWith("Table 3-2-1: Summary Table of Overlay Zones\t") && idoLines[1].startsWith("Previous Zone or Overlay\t") && idoLines.every((l: string) => l.split("\t").length === idoLines[0].split("\t").length), JSON.stringify(idoLines.slice(0, 3)));
  const idoCite = await r.evaluate(`${H} await click(sr(document.querySelector('.mcw-bar-host')), 'Cite'); await new Promise((r) => setTimeout(r, 300)); return clip();`);
  check("American Legal: the IDO's short heading number cites in full",
    idoCite.startsWith("Albuquerque, NM Integrated Development Code § 14-16-3-2, OVERLAY ZONE SUMMARY TABLE."), idoCite);
  await c.send("Extensions.uninstall", { id: allowedId }).catch(() => {});
}

c.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
Deno.exit(failed ? 1 : 0);
