// Toolbar popup: open the drawer on this tab (or reload a tab Easement isn't running on yet),
// recent pins with a Cite button each, copying all pins out, Settings and About.
// It also opens as a tab at popup.html#backup, to restore a backup (see restorePins).
"use strict";
const MCW = globalThis.MCW;
const $ = (s) => document.querySelector(s);
const send = (type, payload) => chrome.runtime.sendMessage({ type, payload }).then((r) => (r?.ok ? r.data : Promise.reject(new Error(r?.error))));
const RECENT = 5;
// Sites that need the person's OK first, by the name the popup shows.
const OPTIONAL_ORIGINS = { "American Legal": ["https://codelibrary.amlegal.com/*"] };

$("#mark").innerHTML = MCW.markSvg(20);
$("#open-settings").innerHTML = MCW.ICONS.gear;
$("#copy-all-icon").innerHTML = MCW.ICONS.copy;
$("#copy-citations-icon").innerHTML = MCW.ICONS.cite;
for (const b of document.querySelectorAll("[data-back]")) b.innerHTML = MCW.ICONS.back;

let state = { pins: [], settings: {} };

// One view at a time: the main one, Settings or About. Back (or Escape) returns to the main view
// and puts focus back on the button that opened the view.
let opener = null;
const mainParts = () => [$(".pop"), $("#foot")];
function showView(view, from) {
  opener = from || opener;
  for (const m of mainParts()) m.hidden = true;
  for (const v of document.querySelectorAll(".view")) v.hidden = v !== view;
  $("#open-settings").setAttribute("aria-pressed", String(view === $("#settings")));
  scrollTo(0, 0);
  view.querySelector("h2").focus();
}
function showMain() {
  for (const v of document.querySelectorAll(".view")) v.hidden = true;
  for (const m of mainParts()) m.hidden = false;
  $("#open-settings").setAttribute("aria-pressed", "false");
  opener?.focus();
  opener = null;
}
for (const b of document.querySelectorAll("[data-back]")) b.addEventListener("click", () => {
  // Back from About goes to Settings, where About is opened from.
  if (!$("#about").hidden) { openSettings(); return; }
  showMain();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.querySelector(".view:not([hidden])")) { e.preventDefault(); showMain(); }
});

function applyTheme() { document.documentElement.dataset.theme = state.settings.theme || "system"; }

const newestFirst = () => [...state.pins].sort((a, b) => (Number(b.pinnedAt) || 0) - (Number(a.pinnedAt) || 0));
async function copyCitation(pin) {
  const text = MCW.formatCitation(pin, state.settings.citationStyle, { includeLink: state.settings.includeLink });
  try { await navigator.clipboard.writeText(text); return text; } catch { return null; }
}
async function copyAll() {
  if (!state.pins.length) return false;
  const pins = state.pins.map((p) => {
    const box = document.createElement("div");
    box.append(MCW.safeFragment(p.html || "", document));
    return { ...p, html: box.innerHTML };
  });
  const style = state.settings.citationStyle;
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([MCW.pinsToHtml(pins, style)], { type: "text/html" }),
      "text/plain": new Blob([MCW.pinsToText(pins, style)], { type: "text/plain" }),
    })]);
    return true;
  } catch {
    try { await navigator.clipboard.writeText(MCW.pinsToText(pins, style)); return true; } catch { return false; }
  }
}
async function copyCitations() {
  if (!state.pins.length) return false;
  const { citationStyle, includeLink } = state.settings;
  try { await navigator.clipboard.writeText(MCW.pinsToCitations(state.pins, citationStyle, { includeLink })); return true; } catch { return false; }
}
const today = () => new Date().toISOString().slice(0, 10);
function saveFile(filename, text, type) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportPins() {
  if (!state.pins.length) return;
  saveFile(`pinned-code-sections-${today()}.md`, MCW.pinsToMarkdown(state.pins, state.settings.citationStyle), "text/markdown;charset=utf-8");
}
function backupPins() {
  if (state.pins.length) saveFile(`easement-backup-${today()}.json`, MCW.pinsToBackup(state.pins), "application/json");
}
// A popup closes when it loses focus, and on some systems the file picker takes the focus, which would
// drop the chosen file. So from the popup, Restore opens this same page in a tab, where it can wait.
async function restorePins() {
  if (!(await chrome.tabs.getCurrent())) {
    await chrome.tabs.create({ url: chrome.runtime.getURL("popup/popup.html#backup") });
    window.close();
    return null;
  }
  const file = await MCW.chooseBackupFile();
  if (!file) return null;
  const { pins, skipped } = await MCW.readBackupFile(file);
  const { added, already } = await send("importPins", { pins });
  state = await send("getState");
  render();
  return MCW.restoreSummary({ added, already, skipped });
}

function render() {
  const n = state.pins.length;
  $("#pin-count").textContent = n ? `${n} pinned` : "Nothing pinned yet.";
  $("#copy-all").hidden = n === 0;
  $("#copy-citations").hidden = n === 0;
  $("#recent").hidden = n === 0;
  $("#recent-count").textContent = n > RECENT ? `${RECENT} of ${n}` : "";
  $("#recent-list").replaceChildren(...newestFirst().slice(0, RECENT).map((pin) => {
    const name = pin.number || pin.heading || "pin";
    const cite = MCW.el(document, "button", { type: "button", class: "db-btn db-btn--icon", "aria-label": `Copy citation for ${name}`, title: "Copy a citation", html: MCW.ICONS.cite });
    const status = MCW.el(document, "span", { class: "pop-copied", "aria-hidden": "true" });
    cite.addEventListener("click", async () => {
      const text = await copyCitation(pin);
      status.textContent = text ? "Copied" : "";
      setTimeout(() => { status.textContent = ""; }, 1600);
      $("#recent-note").textContent = text ? [`Copied: ${text}`, MCW.citationNote(pin, state.settings.citationStyle)].filter(Boolean).join(" ") : "Couldn't copy. Try again.";
    });
    return MCW.el(document, "li", {},
      MCW.el(document, "div", { class: "pop-pin" },
        MCW.el(document, "span", { class: "pop-pin-line" },
          MCW.el(document, "span", { class: "pop-num", text: pin.number || "" }),
          MCW.el(document, "span", { class: "pop-place", text: pin.jurisdiction || "" })),
        MCW.el(document, "span", { class: "pop-heading", text: MCW.displayHeading(pin.heading) })),
      status, cite);
  }));
}

$("#copy-all").addEventListener("click", async () => {
  const ok = await copyAll();
  const lbl = $("#copy-all .lbl");
  lbl.textContent = ok ? "Copied" : "Couldn't copy";
  $("#recent-note").textContent = ok ? `Copied ${state.pins.length} pins, with their headings and tables.` : "Couldn't copy. Try again.";
  setTimeout(() => { lbl.textContent = "Copy all"; }, 1600);
});

$("#copy-citations").addEventListener("click", async () => {
  const ok = await copyCitations();
  const lbl = $("#copy-citations .lbl");
  const n = state.pins.length;
  lbl.textContent = ok ? "Copied" : "Couldn't copy";
  $("#recent-note").textContent = ok ? `Copied ${n} citation${n === 1 ? "" : "s"}, in section order.` : "Couldn't copy. Try again.";
  setTimeout(() => { lbl.textContent = "Copy citations"; }, 1600);
});

function openSettings() {
  $("#settings-body").replaceChildren(MCW.buildSettings(document, {
    settings: { ...state.settings },
    pinCount: () => state.pins.length,
    save: (patch) => send("settings", patch)
      .then((settings) => { state.settings = settings; applyTheme(); })
      .catch((err) => console.warn("[Easement] Could not save settings:", err)),
    copyAll,
    copyCitations,
    exportPins,
    backupPins,
    restorePins,
    clearPins: async () => { await send("clearPins"); state.pins = []; render(); },
    openShortcuts: () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }),
    showAbout: () => {
      $("#about-body").replaceChildren(MCW.buildAbout(document));
      showView($("#about"));
    },
  }));
  showView($("#settings"), opener || $("#open-settings"));
}
// The Settings button opens its view, or goes back to the main one when Settings is showing.
$("#open-settings").addEventListener("click", (e) => {
  if (!$("#settings").hidden) return showMain();
  opener = e.currentTarget;
  openSettings();
});

(async () => {
  state = await send("getState");
  applyTheme();
  render();
  if (location.hash === "#backup") {
    openSettings();
    $("#settings [data-ctl=restore]").focus();
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try { host = new URL(tab?.url || "").hostname; } catch { /* no URL for this tab */ }
  const site = host === "library.municode.com" ? "Municode"
    : /(^|\.)ecode360\.com$/.test(host) ? "eCode360"
    : host === "codelibrary.amlegal.com" ? "American Legal" : "";
  if (!site) { $("#off-site").hidden = false; return; }
  $("#reload").addEventListener("click", async () => { await chrome.tabs.reload(tab.id); window.close(); });
  // American Legal is opt-in: Easement may read it only after the person allows it here. The popup can
  // see this tab's address before that because opening the popup grants activeTab.
  const optional = OPTIONAL_ORIGINS[site];
  if (optional && !(await chrome.permissions.contains({ origins: optional }))) {
    $("#opt-in").hidden = false;
    $("#turn-on").addEventListener("click", async () => {
      let ok = false;
      try { ok = await chrome.permissions.request({ origins: optional }); } catch { /* treated as no */ }
      if (!ok) {
        $("#opt-in-note").textContent = "Easement stays off on American Legal. You can turn it on here any time.";
        return;
      }
      // The service worker registers the scripts and starts Easement on this tab when the permission lands.
      $("#opt-in").hidden = true;
      await showRunning(tab, site, 10);
    });
    return;
  }
  await showRunning(tab, site, 1);
})().catch((err) => console.warn("[Easement] Popup could not load:", err));

// Is Easement running on this tab? Tabs opened before it was installed need one reload. Right after a
// site is turned on, Easement is still starting there, so it asks a few times.
async function showRunning(tab, site, tries) {
  let running = false;
  for (let i = 0; i < tries && !running; i++) {
    if (i) await new Promise((r) => setTimeout(r, 300));
    try { await chrome.tabs.sendMessage(tab.id, { type: "ping" }); running = true; } catch { /* not yet */ }
  }
  if (!running) {
    $("#needs-reload").hidden = false;
    return;
  }
  $("#on-site").hidden = false;
  $("#site-name").textContent = `On for this page · ${site}`;
  // The button follows the drawer on this tab.
  const key = `drawer:${tab.id}`;
  const isOpen = !!(await chrome.storage.session.get(key))[key];
  $("#toggle").textContent = isOpen ? "Close your pins" : "Open your pins";
  $("#toggle").addEventListener("click", async () => {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: "toggleDrawer" });
      window.close();
    } catch {
      $("#on-site").hidden = true;
      $("#needs-reload").hidden = false;
    }
  });
}
