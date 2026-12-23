// Service worker: the one writer for storage, the right-click menu and the keyboard shortcut.
// Nothing here talks to the network.
"use strict";

const DEFAULT_SETTINGS = {
  citationStyle: "plain", // "plain" | "bluebook" | "markdown"
  includeLink: true,
  theme: "system", // "dark" | "light" | "system"
  drawerWidth: 420,
};
// Whether the drawer is open is kept per tab, in session storage (cleared when the browser closes),
// so opening your pins on one tab doesn't cover the next code page you open.
const drawerKey = (tabId) => `drawer:${tabId}`;
const STORAGE_VERSION = 1;
const HOSTS = ["https://library.municode.com/*", "https://ecode360.com/*", "https://*.ecode360.com/*"];

async function getAll() {
  const got = await chrome.storage.local.get(["pins", "settings"]);
  return { pins: Array.isArray(got.pins) ? got.pins : [], settings: { ...DEFAULT_SETTINGS, ...(got.settings || {}) } };
}

// Writes are queued so two tabs pinning at once can't undo each other.
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const HANDLERS = {
  async getState(_payload, sender) {
    const all = await getAll();
    const tabId = sender?.tab?.id;
    if (tabId != null) all.drawerOpen = !!(await chrome.storage.session.get(drawerKey(tabId)))[drawerKey(tabId)];
    return all;
  },
  async drawer({ open }, sender) {
    const tabId = sender?.tab?.id;
    if (tabId == null) return {};
    if (open) await chrome.storage.session.set({ [drawerKey(tabId)]: true });
    else await chrome.storage.session.remove(drawerKey(tabId));
    return {};
  },
  async openShortcuts() {
    await chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    return {};
  },
  async pin(payload) {
    const { restore, ...pin } = payload || {};
    if (!pin || typeof pin.id !== "string" || !/^https:\/\//.test(String(pin.url || ""))) throw new Error("Couldn't read that section.");
    const { pins } = await getAll();
    const rest = pins.filter((p) => p.id !== pin.id);
    // Undo puts a removed pin back where it was, so it keeps its original time.
    rest.push({ ...pin, pinnedAt: restore && Number(pin.pinnedAt) ? Number(pin.pinnedAt) : Date.now() });
    await chrome.storage.local.set({ pins: rest });
    return { count: rest.length };
  },
  // Restoring a backup only adds. A pin that's already here stays as it is, even if the backup's copy differs.
  async importPins({ pins: incoming }) {
    if (!Array.isArray(incoming)) throw new Error("Couldn't read that backup.");
    const { pins } = await getAll();
    const have = new Set(pins.map((p) => p.id));
    const fresh = incoming.filter((p) => typeof p?.id === "string" && /^https:\/\//.test(String(p.url || "")) && !have.has(p.id));
    if (fresh.length) await chrome.storage.local.set({ pins: [...pins, ...fresh] });
    return { added: fresh.length, already: incoming.length - fresh.length };
  },
  async unpin({ id }) {
    const { pins } = await getAll();
    await chrome.storage.local.set({ pins: pins.filter((p) => p.id !== id) });
    return {};
  },
  async clearPins() {
    await chrome.storage.local.set({ pins: [] });
    return {};
  },
  async settings(patch) {
    const { settings } = await getAll();
    const next = { ...settings };
    for (const [k, v] of Object.entries(patch || {})) if (k in DEFAULT_SETTINGS) next[k] = v;
    await chrome.storage.local.set({ settings: next });
    return next;
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handler = HANDLERS[msg?.type];
  if (!handler) return false;
  serial(() => handler(msg.payload || {}, sender))
    .then((data) => reply({ ok: true, data }))
    .catch((err) => {
      const quota = /quota/i.test(String(err?.message));
      reply({ ok: false, error: quota ? "Storage is full. Remove a few large pins and try again." : String(err?.message || err) });
    });
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const { storageVersion } = await chrome.storage.local.get("storageVersion");
    if (storageVersion !== STORAGE_VERSION) await chrome.storage.local.set({ storageVersion: STORAGE_VERSION });
  } catch (err) {
    console.warn("[Easement] Could not record the storage version:", err);
  }
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "mcw-cite-selection",
      title: "Copy with citation",
      contexts: ["selection"],
      documentUrlPatterns: HOSTS,
    });
  });
});

const tell = (tabId, type) => chrome.tabs.sendMessage(tabId, { type }).catch(() => {});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "mcw-cite-selection" && tab?.id) tell(tab.id, "citeSelection");
});

chrome.tabs.onRemoved.addListener((tabId) => { chrome.storage.session.remove(drawerKey(tabId)).catch(() => {}); });

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-pins") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) tell(tab.id, "toggleDrawer");
});
