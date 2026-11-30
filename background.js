// Service worker: the one writer for storage, the right-click menu and the keyboard shortcut.
// Nothing here talks to the network.
"use strict";

const DEFAULT_SETTINGS = {
  citationStyle: "plain", // "plain" | "bluebook" | "markdown"
  includeLink: true,
  theme: "system", // "dark" | "light" | "system"
  drawerWidth: 420,
  drawerOpen: false,
  introDone: false,
};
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
  async getState() {
    return getAll();
  },
  async pin(pin) {
    if (!pin || typeof pin.id !== "string" || !/^https:\/\//.test(String(pin.url || ""))) throw new Error("Couldn't read that section.");
    const { pins } = await getAll();
    const rest = pins.filter((p) => p.id !== pin.id);
    rest.push({ ...pin, pinnedAt: Date.now() });
    await chrome.storage.local.set({ pins: rest });
    return { count: rest.length };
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

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const handler = HANDLERS[msg?.type];
  if (!handler) return false;
  serial(() => handler(msg.payload || {}))
    .then((data) => reply({ ok: true, data }))
    .catch((err) => {
      const quota = /quota/i.test(String(err?.message));
      reply({ ok: false, error: quota ? "Storage is full. Remove a few large pins and try again." : String(err?.message || err) });
    });
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  const { storageVersion } = await chrome.storage.local.get("storageVersion");
  if (storageVersion !== STORAGE_VERSION) await chrome.storage.local.set({ storageVersion: STORAGE_VERSION });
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

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-pins") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) tell(tab.id, "toggleDrawer");
});
