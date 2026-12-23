# Easement: security and permissions review

*2026-12-04, against `main` at 1.0.0 (commit 02dcb38), before the first store submission. Review only: no extension
code was changed. Modeled on Tirekick's `store/SECURITY-REVIEW.md`.*

**Verdict: nothing blocks submission.** No remote code, no `eval`, no network requests at all, no
`externally_connectable`, a narrow set of hosts, and every page-derived string that is shown again goes through an
allow-list sanitizer. `deno task pack` builds 30 files, about 269 KB, with no tests or source maps, and fails if a
network call appears in the shipped code. Three small hardening ideas are listed at the end for a later release.

*Update 2026-12-22: the shadow roots are now closed, scripted clicks and keys are ignored, and Copy and Download no
longer put anything in the page. Before this, a code site's own scripts could read the pins in the drawer and press its
buttons.*

## Manifest

| Item | Finding |
|---|---|
| `permissions` | `storage`, `unlimitedStorage`, `contextMenus`, `clipboardWrite`. Each is used (see `store/LISTING.md`). No `tabs`, `scripting`, `activeTab`, `cookies`, `webRequest` or `<all_urls>`. |
| `host_permissions` | `library.municode.com`, `ecode360.com`, `*.ecode360.com`, all https. Only used for the content script; nothing is fetched from them. |
| Content script | Same three patterns, `document_idle`, six plain files. All interface is drawn inside open shadow roots, so the page's CSS can't restyle it and its CSS can't leak out. |
| `web_accessible_resources` | `styles/*` and `fonts/*`, to the three hosts only, with `use_dynamic_url: true`, so other sites can't probe for the extension. No scripts or HTML are exposed. |
| CSP | Manifest V3 default for extension pages (no inline script in `popup/popup.html`). |
| `minimum_chrome_version` | 130. |

## Network

None. `background.js` says so at the top, and a search of the shipped code finds no `XMLHttpRequest`, `WebSocket`,
`EventSource` or `sendBeacon`. The only `fetch` is in `content/ui.js`, reading the extension's own three stylesheets
through `chrome.runtime.getURL` so they can be adapted to the shadow root. The pack script now enforces both.

## Page text in, markup out

Easement copies text and tables from code pages, stores them, and shows them again in the drawer, the compare dialog
and the clipboard. That's the one place a hostile page could try to inject markup.

- `content/dom.js` rebuilds every pinned section from an allow-list of tags (`P`, lists, table parts, `SUP`, `SUB`,
  `BR`, `B`/`STRONG`/`I`/`EM`/`U`, `BLOCKQUOTE`, `DL`, `PRE`) with **no attributes** except numeric `colspan` and
  `rowspan` (capped at 1000). Scripts, styles, forms, media, iframes and hidden nodes are dropped. It builds into a
  separate `createHTMLDocument`, so nothing runs while it works.
- The same sanitizer runs again whenever stored markup is used (`safeFragment`: drawer, compare, Copy all), so an
  edited `chrome.storage` can't inject either.
- Other `innerHTML` uses are the extension's own constant icon strings and the mark SVG (`lib/panels.js`,
  `popup/popup.js`, `content/ui.js`); page text is always set with `textContent`.
- Links back to a section ("Open on Municode") go through `MCW.safeUrl`, which allows only `https:` addresses.

## Messages

- `background.js` answers only named handlers (`getState`, `drawer`, `pin`, `unpin`, `clearPins`, `settings`,
  `openShortcuts`); there is no `onMessageExternal`, so only the extension's own pages and content scripts can call it.
  `pin` requires a string id and an `https:` URL. `settings` accepts only known keys. Writes are queued so two tabs
  can't undo each other.
- The content script handles `toggleDrawer`, `ping` and `citeSelection` from the background only.

## Clipboard

Writes only, on a click or the right-click item; never `readText`. Rich copies (`text/html`) are built from sanitized
markup with the extension's own fields escaped (unit-tested in `tests/core.test.js`).

## Ground rules (README)

Easement reads only the page in front of the person, never crawls or calls the publishers' APIs, and never gets past
a bot check (the browser tests use trimmed copies of the sites' markup in `tests/e2e/fixtures/`).

## Hardening ideas for later (none block submission)

- **L1.** `settings` checks keys but not values (`drawerWidth` could be stored as any number or string). Clamp it and
  accept only the known values for `citationStyle` and `theme`.
- **L2.** `MCW.safeUrl` accepts any `https:` address. Pins only ever come from the two hosts, so the "Open on" link
  could also check the host against the manifest's list.
- **L3.** `pin` stores whatever fields the content script sends. Keeping only the known fields (and a size cap on
  `html`/`text`) would make an oversized or odd record impossible.
