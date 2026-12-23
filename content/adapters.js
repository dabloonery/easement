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
// American Legal checked against saved pages on 2026-12-23 (Albuquerque, NM: Code of Ordinances and IDO).
(function (root) {
  "use strict";
  const MCW = (root.MCW = root.MCW || {});
  const { clean, parseSectionLabel, amlegalPlace } = MCW;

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


  // ---- American Legal Publishing (codelibrary.amlegal.com) --------------------------------
  // Opt-in: runs only after the person allows the site from the popup (optional host permission).
  // Addresses are /codes/<client>/<version>/<code>/<nodeId>, e.g.
  // /codes/albuquerque/latest/albuquerque_nm/0-0-0-109097. React app. The page draws a run of documents
  // (chapter, article, sections), each in <div id="section-N"><div class="jsx-parser"><div>. In a section's
  // block, the heading is <div id="rid-<nodeId>" class="Section toc-destination rbox"><h5><a name="JD_1-1-1">
  // followed by its text as sibling <div class="rbox Normal-Level"> blocks. The anchor name carries the full
  // section number even where the heading prints a short one (the IDO's "3-2" is § 14-16-3-2). Tables come
  // twice: a header copy (.xsl-table--header) and the full table (.xsl-table--body).
  const AMLEGAL_PATH = /^\/codes\/([^/]+)\/([^/]+)\/([^/]+)(?:\/([^/?#]+))?/;
  const amlegal = {
    id: "amlegal",
    name: "American Legal",
    skip: [".mcw-host", ".rbox.Section", ".code-options", ".annotation-drawer", ".xsl-table--header"],
    matches: (loc) => loc.hostname === "codelibrary.amlegal.com" && AMLEGAL_PATH.test(loc.pathname),
    context() {
      const [, , version, code] = location.pathname.match(AMLEGAL_PATH) || [];
      // Breadcrumb: NM > Albuquerque > Albuquerque Code of Ordinances > § 1-1-1 TITLE OF CODE.
      const crumbs = [...document.querySelectorAll(".codenav__breadcrumbs .breadcrumb-item")].map((el) => clean(el.textContent));
      return {
        jurisdiction: amlegalPlace(crumbs, code),
        codeTitle: (crumbs.length >= 4 && crumbs[2]) || "Code of Ordinances",
        version: amlegalVersion(version),
      };
    },
    sections() {
      const [, client, , code] = location.pathname.match(AMLEGAL_PATH) || [];
      const out = [];
      for (const box of document.querySelectorAll('.rbox.Section[id^="rid-"]')) {
        const headingEl = box.querySelector("h1, h2, h3, h4, h5, h6");
        const contentEl = box.parentElement;
        if (!headingEl || !contentEl || contentEl === document.body) continue;
        const nodeId = box.id.slice(4);
        const label = clean(headingEl.textContent);
        const anchor = clean(headingEl.querySelector('a[name^="JD_"]')?.getAttribute("name")?.slice(3));
        let { number, heading } = parseSectionLabel(label);
        if (anchor && /\d/.test(anchor)) {
          number = `§ ${anchor}`;
          // Drop the number as printed ("§ 1-1-1", "3-2") from the heading.
          heading = label.replace(/^§*\s*[\d][\w.\-]*\s*/, "").replace(/\.$/, "");
        }
        if (!number && !heading) continue;
        out.push({
          key: `amlegal:${client}:${code}:${nodeId}`,
          number, heading,
          url: `${location.origin}/codes/${client}/latest/${code}/${nodeId}`,
          headingEl, contentEl,
          barParent: headingEl,
          root: contentEl,
        });
      }
      return out;
    },
    tableAnchor: (table) => table.closest(".xsl-table--scroll") || table,
  };

  // The supplement the page shows, like "2026 S-96", with "(current)" dropped. A version in the address
  // other than "latest" is used when the picker can't be read.
  function amlegalVersion(fromPath = "") {
    const picker = document.querySelector('.codenav__versions button[aria-label="Select version"]');
    const shown = clean(picker?.getAttribute("title") || picker?.textContent).replace(/\s*\(current\)$/i, "");
    if (shown) return shown;
    return fromPath && fromPath !== "latest" ? decodeURIComponent(fromPath) : "";
  }

  const ADAPTERS = [municode, ecode360, amlegal];
  MCW.adapterFor = (loc = location) => ADAPTERS.find((a) => a.matches(loc)) || null;
  MCW.ADAPTERS = ADAPTERS;
})(globalThis);
