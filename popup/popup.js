// Toolbar popup: open the drawer on this tab, Settings and About.
"use strict";
const MCW = globalThis.MCW;
const $ = (s) => document.querySelector(s);
const send = (type, payload) => chrome.runtime.sendMessage({ type, payload }).then((r) => (r?.ok ? r.data : Promise.reject(new Error(r?.error))));

$("#mark").innerHTML = MCW.markSvg(18);
$("#open-about").innerHTML = MCW.ICONS.info;
$("#open-settings").innerHTML = MCW.ICONS.gear;
for (const b of document.querySelectorAll("[data-back]")) b.innerHTML = MCW.ICONS.back;

let state = { pins: [], settings: {} };

// One view at a time: the main one, Settings or About. Back (or Escape) returns to the main view
// and puts focus back on the button that opened the view.
let opener = null;
function showView(view, from) {
  opener = from || opener;
  $(".pop").hidden = true;
  for (const v of document.querySelectorAll(".view")) v.hidden = v !== view;
  for (const b of [$("#open-about"), $("#open-settings")]) b.setAttribute("aria-pressed", String(b === opener));
  scrollTo(0, 0);
  view.querySelector("h2").focus();
}
function showMain() {
  for (const v of document.querySelectorAll(".view")) v.hidden = true;
  $(".pop").hidden = false;
  for (const b of [$("#open-about"), $("#open-settings")]) b.setAttribute("aria-pressed", "false");
  opener?.focus();
  opener = null;
}
for (const b of document.querySelectorAll("[data-back]")) b.addEventListener("click", showMain);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.querySelector(".view:not([hidden])")) { e.preventDefault(); showMain(); }
});

function applyTheme() { document.documentElement.dataset.theme = state.settings.theme || "system"; }
function renderCount() {
  const n = state.pins.length;
  $("#pin-count").textContent = n ? `${n} section${n === 1 ? "" : "s"} pinned, saved in this browser.` : "Nothing pinned yet.";
}

// The top-bar buttons open their view, or go back to the main one when it's already showing.
$("#open-about").addEventListener("click", (e) => {
  if (!$("#about").hidden) return showMain();
  $("#about-body").replaceChildren(MCW.buildAbout(document));
  showView($("#about"), e.currentTarget);
});
$("#open-settings").addEventListener("click", (e) => {
  if (!$("#settings").hidden) return showMain();
  $("#settings-body").replaceChildren(MCW.buildSettings(document, {
    settings: { ...state.settings },
    pinCount: () => state.pins.length,
    save: async (patch) => { state.settings = await send("settings", patch); applyTheme(); },
    exportPins: () => {
      if (!state.pins.length) return;
      const md = MCW.pinsToMarkdown(state.pins, state.settings.citationStyle);
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" })),
        download: `pinned-code-sections-${new Date().toISOString().slice(0, 10)}.md`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    clearPins: async () => { await send("clearPins"); state.pins = []; renderCount(); },
  }));
  showView($("#settings"), e.currentTarget);
});

(async () => {
  state = await send("getState");
  applyTheme();
  renderCount();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try { host = new URL(tab?.url || "").hostname; } catch { /* no URL for this tab */ }
  const site = host === "library.municode.com" ? "Municode" : /(^|\.)ecode360\.com$/.test(host) ? "eCode360" : "";
  $("#on-site").hidden = !site;
  $("#off-site").hidden = !!site;
  if (site) {
    $("#site-name").textContent = `Ready on ${site}`;
    $("#toggle").addEventListener("click", async () => {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: "toggleDrawer" });
        window.close();
      } catch {
        $("#site-name").textContent = "Reload this page to start";
        $("#on-site .db-led").className = "db-led db-led--warn";
      }
    });
  }
})();
