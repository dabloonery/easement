// Tiny Chrome DevTools Protocol client (same approach as Tirekick's tests).
// deno-lint-ignore-file no-explicit-any
export async function connect(port = 9222) {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const listeners: ((m: any) => void)[] = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m));
  };
  const send = (method: string, params: any = {}, sessionId?: string) => new Promise<any>((res, rej) => {
    const i = ++id;
    pending.set(i, (m: any) => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
    ws.send(JSON.stringify({ id: i, method, params, sessionId }));
  });
  return { send, on: (l: (m: any) => void) => listeners.push(l), close: () => ws.close() };
}

// Runs code in a page the way Easement's own content script sees it. Easement's shadow roots are closed and it
// ignores clicks made by scripts, so the tests use the extension's isolated world (where chrome.dom can open the
// roots) and real mouse input:
//   sr(host)      the shadow root of one of Easement's elements
//   press(el)     moves the mouse to el and clicks it
// `page` runs code in the page's own world instead, with no more access than the site's scripts have.
export async function extensionPage(c: Awaited<ReturnType<typeof connect>>, sessionId: string, extId: string) {
  let context = 0;
  const run = async (expression: string, contextId?: number) => {
    const r = await c.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true, ...(contextId ? { contextId } : {}) }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  c.on(async (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextsCleared") context = 0;
    if (m.method === "Runtime.executionContextCreated" && m.params.context.origin === `chrome-extension://${extId}`) context = m.params.context.id;
    if (m.method === "Runtime.bindingCalled" && m.params.name === "e2ePress") {
      const { id, x, y } = JSON.parse(m.params.payload);
      const mouse = (type: string, more = {}) => c.send("Input.dispatchMouseEvent", { type, x, y, ...more }, sessionId);
      await mouse("mouseMoved");
      await mouse("mousePressed", { button: "left", buttons: 1, clickCount: 1 });
      await mouse("mouseReleased", { button: "left", clickCount: 1 });
      await run(`e2ePressed.get(${id})()`, m.params.executionContextId).catch(() => {}); // the page may have gone
    }
  });
  await c.send("Runtime.enable", {}, sessionId);
  await c.send("Runtime.addBinding", { name: "e2ePress" }, sessionId);
  const PRELUDE = `
    const sr = (host) => (host ? chrome.dom.openOrClosedShadowRoot(host) : null);
    const press = async (el) => {
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      const middle = () => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, seen: b.width > 0 && b.height > 0 }; };
      const hit = ({ x, y }) => { const top = el.getRootNode().elementFromPoint(x, y); return !!top && (el.contains(top) || top.contains(el)); };
      if (!hit(middle())) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); await pause(100); }
      const at = middle();
      if (!at.seen || !hit(at)) throw new Error('covered or not visible: ' + el.outerHTML.slice(0, 120));
      const all = (globalThis.e2ePressed ??= new Map());
      const id = all.size + 1;
      await new Promise((done) => { all.set(id, done); e2ePress(JSON.stringify({ id, x: at.x, y: at.y })); });
    };
  `;
  return {
    evaluate: (expr: string) => {
      if (!context) throw new Error("Easement isn't running on this page yet");
      return run(`(async () => { ${PRELUDE} ${expr} })()`, context);
    },
    page: (expr: string) => run(`(async () => { ${expr} })()`),
  };
}
