// Drives the real extension on the fixture copies of Municode and eCode360 (see run.sh). Reports PASS/FAIL lines.
// deno-lint-ignore-file no-explicit-any
import { connect } from "./cdp.ts";

const PORT = 9223;
const MUNICODE = "https://library.municode.com/tx/austin/codes/land_development_code?nodeId=TIT25LADE_CH25-2ZO_SUBCHAPTER_CUSDERE_ART2PRUSDERE_DIV1RETA_S25-2-492SIDERE";
const ECODE = "https://ecode360.com/38968822";
const SHOTS = Deno.env.get("SHOTS") || ".";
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

async function openPage(url: string) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  await c.send("Page.enable", {}, sessionId);
  await c.send("Runtime.enable", {}, sessionId);
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await c.send("Browser.grantPermissions", { origin: new URL(url).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await c.send("Page.navigate", { url }, sessionId);
  const evaluate = async (expr: string) => {
    const r = await c.send("Runtime.evaluate", { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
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
  await c.send("Page.bringToFront", {}, sessionId);
  return { evaluate, until, shot, key };
}

// Helpers run inside the page. Our shadow roots are open, so the page can reach the buttons.
const H = `
  const drawer = () => document.querySelector('.mcw-drawer-host')?.shadowRoot;
  const bars = () => [...document.querySelectorAll('.mcw-bar-host')];
  const barFor = (num) => bars().find((b) => (b.closest('.chunk, .contentTitle')?.textContent || '').replace(/\u00a0/g, ' ').includes(num));
  const click = (root, label) => { const b = [...root.querySelectorAll('button, a')].find((x) => x.textContent.trim().startsWith(label) || x.dataset.label === label || x.getAttribute('aria-label') === label); if (!b) throw new Error('no button ' + label); b.click(); return b; };
  const clip = () => navigator.clipboard.readText();
  const inDrawer = () => { const a = drawer()?.activeElement; return !!a && (!!a.closest('.mcw-drawer') || !!a.closest('dialog')); };
`;

// ---- Municode ------------------------------------------------------------------------------
{
  const p = await openPage(MUNICODE);
  check("Municode: section buttons appear", await p.until(`return document.querySelectorAll('.mcw-bar-host').length > 0`));
  check("Municode: table buttons appear", await p.until(`return document.querySelectorAll('.mcw-table-host').length >= 2`));
  check("Municode: drawer tab appears", await p.until(`${H} return !!drawer()?.querySelector('.mcw-tab')`));

  // Keyboard focus with no pins yet: the filter box is hidden then, so focus must go somewhere else.
  await p.evaluate(`${H} drawer().querySelector('.mcw-tab').focus();`);
  await p.key("Enter", "Enter", 13);
  check("Drawer: opening it with no pins puts focus inside it", await p.until(`${H} return inDrawer()`, 3000),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await p.evaluate(`${H} [...drawer().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it').focus();`);
  await p.key("Enter", "Enter", 13);
  check("Drawer: Got it keeps focus inside the drawer", await p.until(`${H} return inDrawer() && drawer().querySelector('.db-intro').hidden`, 3000),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await p.key("Escape", "Escape", 27);
  await p.until(`${H} return !drawer().querySelector('.mcw-root').classList.contains('is-open')`, 3000);

  const md = await p.evaluate(`${H}
    const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-492SIDERE'));
    click(host.shadowRoot, 'Markdown');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("Municode: site table copies as Markdown with headers", md.startsWith("|   | LA | RR | SF-1 | CH [12] |\n| --- |"), md.slice(0, 120));
  check("Municode: footnotes kept as [n]", md.includes("CH [12]"), md.slice(0, 400));

  const tsv = await p.evaluate(`${H}
    const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S25-2-491PECOPRUS'));
    click(host.shadowRoot, 'Copy for Excel');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  const lines = tsv.split("\n");
  check("Municode: use table copies for Excel without the title rows", lines[0] === "\tLA\tRR\tSF-1\tSF-2" && lines[1].startsWith("RESIDENTIAL USES\t") && lines.length === 6, JSON.stringify(lines.slice(0, 2)));
  check("Municode: use table rows keep column count", lines.every((l: string) => l.split("\t").length === lines[0].split("\t").length), "ragged rows");

  const cite = await p.evaluate(`${H}
    click(barFor('§ 25-2-492').shadowRoot, 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("Municode: citation names the city, code and section", cite.startsWith("Austin, TX Land Development Code § 25-2-492, SITE DEVELOPMENT REGULATIONS. https://library.municode.com/tx/austin/codes/land_development_code?nodeId="), cite);

  await p.evaluate(`${H} click(barFor('§ 25-2-492').shadowRoot, 'Pin');`);
  check("Municode: pin shows in the drawer tab", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '1'`));
  check("Municode: pin button turns into Unpin", await p.until(`${H} return barFor('§ 25-2-492').shadowRoot.querySelector('[aria-pressed="true"]') !== null`));
  check("Municode: sections loaded later get buttons too", await p.until(`return !!barFor('§ 25-2-493')`.replace('return', `${H} return`)));
  await p.evaluate(`${H} click(barFor('§ 25-2-493').shadowRoot, 'Pin');`);
  await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '2'`);

  await p.evaluate(`${H} drawer().querySelector('.mcw-tab').click();`);
  check("Municode: drawer opens with two cards", await p.until(`${H} return drawer().querySelectorAll('.mcw-card').length === 2`));
  const card = await p.evaluate(`${H}
    const cardEl = [...drawer().querySelectorAll('.mcw-card')].find((c) => c.textContent.includes('25-2-492'));
    cardEl.querySelector('summary').click();
    await new Promise((r) => setTimeout(r, 300));
    return { juris: cardEl.querySelector('.mcw-juris').textContent, tables: cardEl.querySelectorAll('.mcw-body table').length, bars: cardEl.querySelectorAll('.mcw-body .mcw-bar--table').length, version: cardEl.querySelector('.db-meta')?.textContent };`);
  check("Municode: card shows jurisdiction", card.juris === "Austin, TX", JSON.stringify(card));
  check("Municode: saved copy renders its table with buttons", card.tables >= 1 && card.bars >= 1, JSON.stringify(card));
  check("Municode: version is picked up", /Version .*20\d\d/.test(card.version || ""), JSON.stringify(card));
  await p.shot("municode-drawer");

  const safe = await p.evaluate(`${H} return [...drawer().querySelectorAll('.mcw-body *')].every((e) => [...e.attributes].every((a) => a.name === 'colspan' || a.name === 'rowspan' || e.closest('.mcw-bar--table')));`);
  check("Municode: saved markup has no attributes besides spans", safe);
}

// ---- eCode360 ----------------------------------------------------------------------------------
{
  const p = await openPage(ECODE);
  check("eCode360: section buttons appear", await p.until(`return document.querySelectorAll('.mcw-bar-host').length >= 3`));
  await p.until(`return document.querySelector('[id="38968864"] .mcw-bar-host')`, 5000);
  await new Promise((r) => setTimeout(r, 800));
  const placed = await p.evaluate(`return [...document.querySelectorAll('.mcw-bar-host')].map((b) => b.closest('.contentTitle').id + '>' + b.parentElement.className)`);
  check("eCode360: one bar per section, on the title in the text", JSON.stringify(placed) === JSON.stringify(["38968822>titleHeading", "38968842>titleHeading", "38968864>titleHeading"]), JSON.stringify(placed));
  const tbl = await p.evaluate(`${H}
    const hosts = document.querySelectorAll('[id="38968864_content"] .mcw-table-host');
    if (hosts.length !== 1) return 'table bars: ' + hosts.length;
    click(hosts[0].shadowRoot, 'Copy for Excel');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: lists get no table bar; header-less tables copy as data", tbl === "\tArea\t5 acres\n\tWidth (feet)\t400\nMaximum lot coverage\t\t10%", JSON.stringify(tbl));
  const cite = await p.evaluate(`${H}
    click(barFor('§ 57-2').shadowRoot, 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: citation", cite === "East Greenbush, NY Code § 57-2, Scope. https://ecode360.com/38968842", cite);

  await p.evaluate(`${H} click(barFor('§ 57-2').shadowRoot, 'Pin');`);
  check("eCode360: pins from another site add up", await p.until(`${H} return drawer().querySelector('.mcw-tab-count').textContent === '3'`));

  const text = await p.evaluate(`${H}
    const s = document.getElementById('38968842_content');
    const r = document.createRange(); r.selectNodeContents(s.querySelector('.para'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    click(barFor('§ 57-2').shadowRoot, 'Cite');
    await new Promise((r) => setTimeout(r, 300));
    return clip();`);
  check("eCode360: Cite quotes the selected text", text.startsWith('"The scope of this chapter is regulated generally by Town Law'), text);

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
  await p.evaluate(`${H} drawer().querySelector('.mcw-notice-close').click(); return true;`);

  await c.send("Browser.grantPermissions", { origin: "https://ecode360.com", permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  check("eCode360: bundled fonts load", await p.until(`const f = await document.fonts.load('16px "MCW Archivo"'); return f.length > 0 && f[0].status === 'loaded'`, 5000));

  // Compare the two Municode sections... and switch the diff on.
  await p.evaluate(`${H} drawer().querySelector('.mcw-tab').click();`);
  await p.until(`${H} return drawer().querySelectorAll('.mcw-card').length === 3`);
  const cmp = await p.evaluate(`${H}
    const boxes = [...drawer().querySelectorAll('.mcw-card')].filter((c) => /25-2-49[23]/.test(c.textContent)).map((c) => c.querySelector('input[type=checkbox]'));
    boxes[0].click(); boxes[1].click();
    await new Promise((r) => setTimeout(r, 100));
    click(drawer(), 'Compare');
    const dlg = drawer().querySelector('dialog[open]');
    const before = dlg ? dlg.querySelectorAll('.mcw-col').length : 0;
    dlg.querySelector('.mcw-compare-bar input').click();
    await new Promise((r) => setTimeout(r, 300));
    return { before, marks: dlg.querySelectorAll('ins, del').length, note: dlg.querySelector('.mcw-compare-bar .db-meta').textContent };`);
  check("Compare: two columns side by side", cmp.before === 2, JSON.stringify(cmp));
  check("Compare: differences are marked", cmp.marks > 0 && /only on the left/.test(cmp.note), JSON.stringify(cmp));
  await p.shot("compare");
  await p.evaluate(`${H} drawer().querySelector('dialog[open]').close(); click(drawer(), 'Settings');`);
  await wait(300);
  await p.shot("settings");
  check("Settings: opens from the drawer", await p.evaluate(`${H} return !!drawer().querySelector('dialog[open] .mcw-preview')`));

  // Changing a setting rebuilds the cards; closing the dialog must still leave focus in the drawer.
  await p.evaluate(`${H} [...drawer().querySelectorAll('.mcw-card .mcw-mini')].find((b) => b.dataset.ctl === 'text').focus(); click(drawer(), 'Settings'); return true;`);
  await wait(200);
  await p.evaluate(`${H} [...drawer().querySelectorAll('dialog[open] input[type=radio]')].find((i) => i.value === 'bluebook').click(); return true;`);
  await wait(300);
  await p.key("Escape", "Escape", 27);
  check("Drawer: focus comes back after closing Settings", await p.until(`${H} return !drawer().querySelector('dialog[open]') && inDrawer()`, 3000),
    await p.evaluate(`${H} return String(drawer().activeElement?.outerHTML).slice(0, 80)`));
  await p.evaluate(`${H} click(drawer(), 'Settings'); await new Promise((r) => setTimeout(r, 200)); [...drawer().querySelectorAll('dialog[open] input[type=radio]')].find((i) => i.value === 'plain').click(); drawer().querySelector('dialog[open]').close(); return true;`);

  // Removing a pin from the keyboard moves focus to the next card instead of dropping it.
  await p.evaluate(`${H} const b = drawer().querySelector('.mcw-card [data-ctl="remove"]'); b.focus(); return true;`);
  await p.key("Enter", "Enter", 13);
  check("Drawer: removing a pin keeps focus on the next card", await p.until(`${H} return drawer().querySelectorAll('.mcw-card').length === 2 && drawer().activeElement?.matches('.mcw-pick input')`, 4000),
    await p.evaluate(`${H} return drawer().querySelectorAll('.mcw-card').length + ' ' + String(drawer().activeElement?.outerHTML).slice(0, 80)`));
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
    check("Popup: shows the pin count and the off-site note", r.result.value === "2 sections pinned, saved in this browser. | true", r.result.value);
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
    await c.send("Runtime.evaluate", { expression: `document.querySelector('#open-about').click()`, userGesture: true }, sessionId);
    await wait(300);
    const { data } = await c.send("Page.captureScreenshot", { format: "png" }, sessionId);
    await Deno.writeFile(`${SHOTS}/popup-about.png`, Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)));
  }
}

c.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
Deno.exit(failed ? 1 : 0);
