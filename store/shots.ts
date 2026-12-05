// Draws the raw captures for the store screenshots: the real extension, loaded unpacked, on the made-up sample pages
// in store/demo/ (shaped like Municode and eCode360 pages). scripts/store-art.sh runs this through tests/e2e/run.sh
// and then frames each capture under its headline with store/art.html. Not a test: it stops at the first problem.
// deno-lint-ignore-file no-explicit-any
import { connect } from "../tests/e2e/cdp.ts";

const PORT = 9223;
const W = 1400, H = 860;
const MUNICODE = "https://library.municode.com/ca/harbor_point/codes/zoning_code?nodeId=TIT17ZO_CH17.20REDIST";
const ECODE = "https://ecode360.com/90021000";
const OUT = Deno.env.get("SHOTS")!;
const ext = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const c = await connect(PORT);
const extId = (await c.send("Extensions.loadUnpacked", { path: ext })).id;

async function openPage(url: string, width = W, height = H) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  await c.send("Page.enable", {}, sessionId);
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false }, sessionId);
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, sessionId);
  if (url.startsWith("https:")) await c.send("Browser.grantPermissions", { origin: new URL(url).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await c.send("Page.navigate", { url }, sessionId);
  await c.send("Page.bringToFront", {}, sessionId);
  const evaluate = async (expr: string) => {
    const r = await c.send("Runtime.evaluate", { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expr: string, ms = 15000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (await evaluate(expr)) return; } catch { /* still loading */ }
      await wait(250);
    }
    throw new Error(`timed out: ${expr}`);
  };
  const shot = async (name: string) => {
    await wait(400);
    const { data } = await c.send("Page.captureScreenshot", { format: "png" }, sessionId);
    await Deno.writeFile(`${OUT}/${name}.png`, Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)));
    console.log(`${OUT}/${name}.png`);
  };
  return { evaluate, until, shot, front: () => c.send("Page.bringToFront", {}, sessionId), close: () => c.send("Target.closeTarget", { targetId }) };
}

const H_ = `
  const drawer = () => document.querySelector('.mcw-drawer-host')?.shadowRoot;
  const barFor = (num) => [...document.querySelectorAll('.mcw-bar-host')].find((b) => (b.closest('.chunk, .contentTitle')?.textContent || '').replace(/\\u00a0/g, ' ').includes(num));
  const click = (root, label) => { const b = [...root.querySelectorAll('button, a')].find((x) => x.textContent.trim().startsWith(label) || x.getAttribute('aria-label') === label); if (!b) throw new Error('no button ' + label); b.click(); return b; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
`;

// A wider drawer than the 420 px default, so the pinned table's numbers don't wrap.
{
  const s = await openPage(`chrome-extension://${extId}/popup/popup.html`, 340, 560);
  await wait(800);
  await s.evaluate(`await chrome.storage.local.set({ settings: { citationStyle: "plain", includeLink: true, theme: "system", drawerWidth: 540 } });`);
  await s.close();
}

// Pins: three sections from Harbor Point, then one from Elm Ridge.
const m = await openPage(MUNICODE);
await m.until(`${H_} return !!barFor('§ 17.20.040') && !!drawer()?.querySelector('.mcw-tab')`);
for (const n of ["§ 17.20.020", "§ 17.20.030", "§ 17.20.040"]) await m.evaluate(`${H_} click(barFor('${n}').shadowRoot, 'Pin'); await sleep(300);`);
const e = await openPage(ECODE);
await e.until(`${H_} return !!barFor('§ 210-14')`);
await e.evaluate(`${H_} click(barFor('§ 210-14').shadowRoot, 'Pin'); await sleep(300);`);
await e.until(`${H_} return drawer().querySelector('.mcw-tab-count').textContent === '4'`);

// 3. Copy for Excel: the press, and what landed on the clipboard (store/art.html draws it as a spreadsheet).
await m.front();
await wait(300);
await m.evaluate(`window.scrollTo(0, 0);`);
const tsv = await m.evaluate(`
  const host = [...document.querySelectorAll('.mcw-table-host')].find((h) => h.closest('.chunk').id.endsWith('S17.20.030DEST'));
  host.scrollIntoView({ block: 'center' });
  [...host.shadowRoot.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Copy for Excel')).click();
  await new Promise((r) => setTimeout(r, 400));
  return navigator.clipboard.readText();`);
await Deno.writeTextFile(`${OUT}/excel.tsv`, tsv);
await m.shot("raw-excel");

// 2. Cite with a quote: select (B) of the ADU section and press Cite.
await m.evaluate(`${H_}
  const chunk = document.getElementById('c_TIT17ZO_CH17.20REDIST_S17.20.040ACDWUN');
  chunk.scrollIntoView({ block: 'start' }); window.scrollBy(0, -40);
  const para = chunk.querySelectorAll('.content1')[1];
  const r = document.createRange(); r.selectNodeContents(para);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  click(barFor('§ 17.20.040').shadowRoot, 'Cite'); await sleep(400);`);
await m.until(`const r = document.querySelector('.mcw-receipt-host')?.shadowRoot?.querySelector('.mcw-receipt'); return r && !r.hidden;`);
await m.shot("raw-cite");
await m.evaluate(`getSelection().removeAllRanges(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 300));`);

// 1. The drawer: two places, the development standards opened.
await m.evaluate(`${H_} window.scrollTo(0, 0); drawer().querySelector('.mcw-tab').click(); await sleep(500);
  const row = [...drawer().querySelectorAll('.mcw-row')].find((r) => r.textContent.includes('17.20.030'));
  row.querySelector('[data-ctl=toggle]').click(); await sleep(400);`);
await m.until(`${H_} return drawer().querySelectorAll('.mcw-group').length === 2`);
await m.shot("raw-pins");

// 4. Compare the two cities' accessory dwelling unit rules, differences marked.
await m.evaluate(`${H_}
  const open = [...drawer().querySelectorAll('.mcw-row [data-ctl=toggle][aria-expanded=true]')]; open.forEach((t) => t.click());
  click(drawer(), 'Compare'); await sleep(150);
  const boxes = [...drawer().querySelectorAll('.mcw-row')].filter((r) => /17\\.20\\.040|210-14/.test(r.textContent)).map((r) => r.querySelector('[data-ctl=pick]'));
  boxes.forEach((b) => b.click()); await sleep(150);
  drawer().querySelector('.mcw-pickbar .db-btn--primary').click(); await sleep(300);
  const dlg = drawer().querySelector('dialog[open]');
  const box = dlg.querySelector('.mcw-compare-bar input'); if (!box.checked) box.click(); await sleep(400);
  document.activeElement?.blur?.(); drawer().activeElement?.blur?.();`);
await m.shot("raw-compare");

// 5. The toolbar popup: recent pins, Copy all, saved in this browser.
const pop = await openPage(`chrome-extension://${extId}/popup/popup.html`, 340, 560);
await wait(1200);
await pop.shot("raw-popup");
c.close();
Deno.exit(0);
