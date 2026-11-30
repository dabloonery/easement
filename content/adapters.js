// One adapter per code publisher. Everything that depends on a site's markup lives here,
// because the sites change their markup without notice and this is what breaks first.
//
// Adapter shape:
//   id, name                      platform id and display name
//   matches(location)             true on this publisher's pages
//   context()                     { jurisdiction, codeTitle, version } for the page
//   sections()                    [{ key, number, heading, url, headingEl, contentEl, barParent }]
//   tableAnchor(table)            element the table buttons go in front of
//   skip                          selectors to leave out of text and saved markup
//
// Checked against the live sites on 2026-11-24 (Austin, TX on Municode; East Greenbush, NY on eCode360).
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});
  const { clean, parseSectionLabel } = MCW;

  const first = (sels, scope = document) => {
    for (const s of sels) {
      const el = scope.querySelector(s);
      if (el && clean(el.textContent)) return el;
    }
    return null;
  };

  // ---- Municode (library.municode.com) ----------------------------------------------
  // Angular app. Each node is <div class="chunk" id="c_<nodeId>"> with .chunk-heading > .chunk-title
  // and .chunk-content. Chunks load as you scroll, so sections() is called again on changes.
  const municode = {
    id: "municode",
    name: "Municode",
    skip: [".mcc_codes_content_action_bar", ".chunk-heading", ".mcw-host"],
    matches: (loc) => loc.hostname === "library.municode.com",
    context() {
      // Title: "<node> | <code> | <City, ST> | Municode Library"
      const parts = document.title.split(" | ").map(clean);
      const at = parts.findIndex((p) => /^Municode Library$/i.test(p));
      let jurisdiction = at >= 1 ? parts[at - 1] : "";
      let codeTitle = at >= 2 ? parts[at - 2] : "";
      if (!jurisdiction) jurisdiction = clean(first(["span.client", "h1.visually-hidden"])?.textContent);
      if (!codeTitle) codeTitle = clean(first([".client-menu-active-sub-selection"])?.textContent) || "Code of Ordinances";
      const crumb = clean(first(["#mcc_desktop_codes_breadcrumb li:first-child"])?.textContent);
      // Breadcrumb root reads "Austin, Texas - Land Development Code" and is a better code name.
      const m = crumb.match(/\s-\s(.+)$/);
      if (m && m[1].length < 80) codeTitle = m[1];
      return { jurisdiction, codeTitle, version: municodeVersion() };
    },
    sections() {
      const out = [];
      for (const chunk of document.querySelectorAll('div.chunk[id^="c_"]')) {
        const contentEl = chunk.querySelector(".chunk-content");
        const titleEl = chunk.querySelector(".chunk-title");
        if (!contentEl || !titleEl || !clean(contentEl.textContent)) continue;
        const nodeId = chunk.id.slice(2);
        const { number, heading } = parseSectionLabel(titleEl.textContent);
        const url = new URL(location.pathname, location.origin);
        url.searchParams.set("nodeId", nodeId);
        out.push({
          key: `municode:${location.pathname}:${nodeId}`,
          number, heading, url: url.href,
          headingEl: titleEl, contentEl,
          barParent: chunk.querySelector(".chunk-heading") || titleEl.parentElement,
          root: chunk,
        });
      }
      return out;
    },
    tableAnchor: (table) => table.closest(".mcc-expandable-table-wrapper") || table,
  };

  function municodeVersion() {
    // The version picker reads "Version: AUG 27, 2026 (Current)".
    for (const el of document.querySelectorAll("button, a, span, div")) {
      if (el.children.length > 3) continue;
      const t = clean(el.textContent);
      const m = t.match(/^Version:?\s*(.{4,40}?)(?:\s*\(current\))?\s*$/i);
      if (m) return clean(m[1]);
    }
    return "";
  }

  // ---- eCode360 (ecode360.com) ------------------------------------------------------
  // React app. Section titles are .contentTitle[data-code-content-type="section"] with id
  // "<guid>_title"; their text is in #<guid>_content. Permalinks are https://ecode360.com/<guid>.
  const ecode360 = {
    id: "ecode360",
    name: "eCode360",
    skip: [".content-selection-checkbox", ".schemeIcons", ".mcw-host"],
    matches: (loc) => loc.hostname === "ecode360.com" || loc.hostname.endsWith(".ecode360.com"),
    context() {
      // Title: "<node> - Town of East Greenbush, NY"
      const t = clean(document.title);
      const i = t.lastIndexOf(" - ");
      const jurisdiction = i >= 0 ? t.slice(i + 3) : "";
      return { jurisdiction, codeTitle: "Code", version: "" };
    },
    sections() {
      // The live page draws each title twice: once in the text (id "<guid>") and once in a header
      // stack (id "<guid>_title"). Use the one in the text when it's there.
      const byGuid = new Map();
      for (const title of document.querySelectorAll('.contentTitle[data-code-content-type="section"]')) {
        const guid = title.dataset.guid || title.id.replace(/_title$/, "");
        if (!guid) continue;
        if (!byGuid.has(guid) || title.id === guid) byGuid.set(guid, title);
      }
      const out = [];
      for (const [guid, title] of byGuid) {
        const contentEl = document.getElementById(`${guid}_content`);
        if (!contentEl || !title.querySelector(".titleHeading")) continue; // still rendering
        const num = clean(title.querySelector(".titleNumber")?.textContent);
        const head = clean(title.querySelector(".titleTitle")?.textContent).replace(/\.$/, "");
        const parsed = num ? { number: num, heading: head } : parseSectionLabel(title.dataset.fullTitle || title.textContent);
        out.push({
          key: `ecode360:${guid}`,
          number: parsed.number, heading: parsed.heading,
          url: `https://ecode360.com/${guid}`,
          headingEl: title, contentEl,
          barParent: title.querySelector(".titleHeading") || title,
          root: title.parentElement,
        });
      }
      return out;
    },
    tableAnchor: (table) => table,
  };

  const ADAPTERS = [municode, ecode360];
  MCW.adapterFor = (loc = location) => ADAPTERS.find((a) => a.matches(loc)) || null;
  MCW.ADAPTERS = ADAPTERS;
})(globalThis);
