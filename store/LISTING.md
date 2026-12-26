# Store listing (Chrome Web Store and Edge Add-ons)

Everything the store's forms ask for, ready to paste. Upload `dist/easement-<version>.zip` from `deno task pack`.
Edge Add-ons takes the same zip, images, and text. Modeled on Tirekick's `store/LISTING.md`.

## Basics

- **Name:** Easement: Pin and Cite Municipal Codes (from the manifest; the interface itself says Easement). Publisher
  names (Municode, eCode360) stay out of the name and the icon and appear in the description as "works on".
- **Summary** (132 characters at most; this is the manifest's description, checked by `deno task pack`):
  Adds Pin, Cite, and Copy table buttons to Municode and eCode360, so the sections and tables you need are easy to keep and paste.
- **Category:** Productivity (if the dashboard asks for a subcategory: Tools).
- **Language:** English (United States)
- **Privacy policy URL:** https://dabloonery.com/easement/privacy/ (the site's copy of `store/PRIVACY.md`, in the
  dabloonery/dabloonery.com repo at `easement/privacy/index.html`)
- **Homepage URL:** https://dabloonery.com/easement (set in the manifest; forwards to the Easement tab on dabloonery.com)
- **Support URL:** https://github.com/dabloonery/easement/issues. Also turn on the **Support** tab in the dashboard,
  since the privacy policy points people there.
- **Publisher display name:** dabloonery (same developer account as Tirekick). The contact email on the account is
  private: **hello@dabloonery.com** (a Cloudflare forward).

## Description

Easement adds a few buttons to code pages on Municode and eCode360. I made it for anyone who spends the day in
zoning and municipal codes and keeps losing track of which section said what.

Pin a section and it goes in a drawer on the side of the page, grouped by city and code. It's still there when you
switch tabs or open another city's code.

Press "Cite" to copy the section with its city, title, and link, and see what it copied. Select some text first if
you want a quote. You can pick plain, Bluebook-style, or Markdown.

Press "Copy table" above any code table, then paste into Excel, Google Sheets, or Numbers. The columns line up, even
with merged cells and footnote markers. The same button can copy the table as Markdown or save a CSV.

Press "Compare" to put two pinned sections next to each other. It can mark the words that differ, for checking one
city's rule against another's, or an old version against the current one.

Press "Copy all" to copy every pin, ready to paste into Word or Google Docs with the headings and tables kept. You
can also save them as one Markdown file.

Your pins stay in your browser. There's nothing to sign up for, and Easement doesn't send anything anywhere. It only
reads the code page you have open, and only to add its buttons and copy what you ask for.

It works on library.municode.com and ecode360.com, and on codelibrary.amlegal.com once you turn it on there, in
Chrome, Edge, Brave, and Vivaldi. It's free, and the code is on
GitHub: github.com/dabloonery/easement

Not affiliated with Municode, General Code (eCode360), or American Legal Publishing. Treat citations as a starting point and check them against
the official code before you file anything.

## Single purpose

Help people who read municipal codes on Municode and eCode360 keep, cite, and copy the code sections and tables they
are reading.

## Permission justifications

| Permission | Why |
|---|---|
| `storage` | Keeps the sections the user pins and their settings (citation style, theme, drawer width) in this browser. Whether the drawer is open on a tab is kept in session storage and cleared when the browser closes. |
| `unlimitedStorage` | Pinned sections keep their text and tables, and zoning tables can be large. This lifts the 10 MB limit on that same local storage so pinning a long section can't fail. Nothing more is stored and nothing leaves the browser. |
| `contextMenus` | One right-click item, "Copy with citation", shown only on selected text on Municode and eCode360 pages, and on American Legal pages once the user has turned Easement on there. |
| `clipboardWrite` | Easement writes to the clipboard only when the user presses a copy button (Cite, Copy table, Copy all) or chooses "Copy with citation". The permission lets the right-click item copy, since a menu click is not a click on the page. Easement never reads the clipboard. |
| Host: `https://library.municode.com/*`, `https://ecode360.com/*`, `https://*.ecode360.com/*` | The two code sites it works on. Its content script adds the Pin, Cite, and Copy table buttons and the pins drawer to code pages there, and reads the section the user pins or cites. It makes no requests to these sites and never reads any other site. |
| `activeTab` | When the user opens Easement's toolbar popup on an American Legal page, it lets the popup see that the tab is on American Legal, so it can offer to turn Easement on there. It reads nothing on the page. |
| `scripting` | Once the user allows American Legal, Easement registers its content script for that site, and starts it on American Legal tabs that are already open so the user doesn't have to reload. |
| Optional host: `https://codelibrary.amlegal.com/*` | American Legal Publishing's code library. Asked for only when the user presses "Turn on for American Legal" in the popup, so people who never use the site never grant it. Once allowed, the content script does there what it does on the other two sites. |

**Content scripts and web-accessible resources:** the content script runs only on the three host patterns above,
and on American Legal once the user allows it. Its
styles and bundled fonts are web-accessible to those pages only, with `use_dynamic_url`, so other sites can't detect
the extension through them.

**Remote code:** No. All code ships in the package; nothing is loaded from the network, and there is no `eval`.
`scripts/pack.mjs` fails the build if a network call appears in the code.

## Privacy practices tab

- **Data collected:** none. Tick nothing. Pinned sections and settings are stored in the user's own browser and never
  sent anywhere; Easement has no server.
- **Certify:** not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not
  used to determine creditworthiness or for lending.

## Screenshots (1280 × 800, in `store/screenshots/`)

Drawn by `scripts/store-art.sh`: the real extension, loaded unpacked in headless Chrome, on made-up sample pages
(`store/demo/`: "Harbor Point, CA" and "Town of Elm Ridge, NY", shaped like Municode and eCode360 pages so the
extension runs on them), each framed under a one-line headline by `store/art.html`. Every image says "Sample pages.
Places and code text are made up." The browser frame is drawn (no browser maker's marks) and no publisher logo
appears. Upload in this order:

1. `1-pins.png`: the pins drawer with sections from two places, one opened to its table. "Pin sections from any
   city's code. They wait in one drawer."
2. `2-cite.png`: a quoted passage and the Cite receipt. "Press Cite for a clean citation.
   See exactly what it copied." (Cite is drawn as a button.)
3. `3-copy-table.png`: a table after pressing "Copy table", beside the same rows pasted into a plain spreadsheet (drawn
   from what Easement put on the clipboard). "Zoning tables paste into a spreadsheet with the columns lined up."
4. `4-compare.png`: two places' accessory dwelling unit rules compared, differences marked. "Compare two cities'
   rules side by side, word by word."

- **Small promo tile:** `store/promo-small.png` (440 × 280). **Marquee:** `store/promo-marquee.png` (1400 × 560;
  only needed to be featured).
- **Store icon:** the manifest's `icons/icon-128.png` (a slab serif E with an amber line crossing it, on a blue tile, 96 px, with 16 px clear space around it; the dabloonery icon family).

To redraw after an interface change: `deno task store-art` (or `scripts/store-art.sh --no-capture` to reframe the
captures already in `store/screenshots/raw/`).

## Notes for the reviewer

Easement needs no account or setup. Open any code on Municode, for example
https://library.municode.com/tx/austin/codes/land_development_code, or any town's code on https://ecode360.com. "Pin" and "Cite" appear next to each section heading, and "Copy table" above each table.
Press "Pin", then the Easement tab on the right edge (or Alt+Shift+P) opens the pins drawer. The toolbar icon opens a popup
with recent pins. Easement makes no network requests at all.

## Before you submit

- [ ] `deno task test` and `deno task e2e` pass, then `deno task pack`. Unzip `dist/easement-1.0.1.zip` into a folder,
      load it with Load unpacked, and try it on a real Municode page and a real eCode360 page (the tests use copies).
- [ ] Look through the four screenshots and two tiles; redraw if the interface changed.
- [ ] The privacy policy page at https://dabloonery.com/easement/privacy/ shows the text in `store/PRIVACY.md` (it names American Legal). Publish it before the upload.
- [x] Clear the name. Checked 2026-12-04: USPTO Trademark Search has 6 marks containing "easement", all dead (none
      live in any class, none for software), and no Chrome Web Store item is named Easement. A quick search, not legal
      advice; repeat it right before submitting.
- [ ] Dashboard contact email: hello@dabloonery.com (verify it in the dashboard).
