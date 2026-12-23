# Notes for agents

Before writing any interface, copy or docs, read the dabloonery Studio Core
(`../dabloonery-studio/STUDIO_CORE.md`) and this product's brand sheet
(`../dabloonery-studio/brands/easement.md`), and follow them. (The studio folder is dabloonery's
own and isn't public; outside contributors can skip this and match the existing UI and copy.) Colors come only from
`styles/tokens.css`, which is built in the studio from `brands/easement/tokens.json` (the studio
look with a drafting-blue accent); change that file, run the studio's `tools/build-tokens.mjs` on it,
and copy the result here.

Standing rules:

- US English. No real names in the repo; use **dabloonery** for the owner and their decisions.
- Only read the page the person is looking at. No crawling, background fetching or publisher APIs.
  Never get past a bot check, including in tests (the live sites block headless Chrome; use the
  fixtures).
- Nothing is sent anywhere. If that ever changes, update `PRIVACY.md`, `store/PRIVACY.md` (and its
  copy on dabloonery.com), the About text and `store/LISTING.md` in the same change (core 3.6).
  `scripts/pack.mjs` fails if a network call appears in the shipped code.
- A change to what the interface looks like means redrawing the store images: `deno task store-art`.
- Keep the extension working without a build step. No dependencies.
- `deno task test`, `deno task e2e` and `deno task pack` green before every commit (CI runs all three).

## How the code fits together

- `lib/core.js`: pure functions (citations, table normalizing, Markdown/CSV/TSV, word diff). No DOM,
  so it's unit tested in Deno. Everything hangs off `globalThis.MCW`.
- `lib/panels.js`: icons, the Settings and About panels. Shared by the popup and the drawer.
- `content/dom.js`: reads the page: table cells (footnotes kept as `[n]`), readable text, and the
  allow-list sanitizer used when pinning and again when showing a pin.
- `content/adapters.js`: one adapter per publisher. Everything that depends on a site's markup is
  here, with the date it was last checked against the live site. Update the fixtures in
  `tests/e2e/fixtures/` when a site changes.
- `content/ui.js`: the Pin and Cite chip next to headings, the citation receipt, the table split
  button, and the drawer (pins grouped by place and code, Compare as a pick mode, Undo after removing). All inside closed
  shadow roots that ignore scripted clicks, so the site's own scripts can't read pins or press buttons; tests reach
  in through `extensionPage` in `tests/e2e/cdp.ts`. `styles/page.css` is their stylesheet; `tokens.css` is rewritten from `:root` to `:host`
  at load.
- `content/main.js`: wires it together, watches for sections loaded on scroll, syncs with storage.
- `background.js`: the only writer to `chrome.storage.local` (queued, so two tabs can't undo each
  other), the right-click "Copy with citation" item and the `Alt+Shift+P` shortcut.
- `popup/`: open the drawer on this tab (or Reload page where Easement isn't running yet), recent pins
  with Cite, Copy citations, Copy all, Settings and About. `popup.html#backup` is the same page in a tab, where
  Restore can wait for the file picker.

Storage: `pins` (array of pinned sections, each with sanitized `html` and plain `text`),
`settings`, `storageVersion`. A new field on a pin also goes in `PIN_FIELDS` in `lib/core.js`, or restoring a backup
drops it. Whether the drawer is open is kept per tab in `chrome.storage.session`
(`drawer:<tabId>`). Shape changes bump `STORAGE_VERSION` in `background.js`.

## Adding a publisher

1. Open a code on the site and record the markup: section containers, heading, number, body,
   permalink, the jurisdiction and code name.
2. Add an adapter in `content/adapters.js` with the date you checked it.
3. Add the host to `manifest.json` (host permissions, content script matches, web accessible
   resources) and to `HOSTS` in `background.js`. A new site after 1.0 goes in as opt-in instead, like American
   Legal: `optional_host_permissions`, web accessible resources, `OPTIONAL_SITES` in `background.js` and
   `OPTIONAL_ORIGINS` in `popup/popup.js`. A new required host makes Chrome switch Easement off for everyone until
   they accept it.
4. Add a trimmed fixture page and checks in `tests/e2e/`.
