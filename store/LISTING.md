# Store listing (Chrome Web Store and Edge Add-ons)

Everything the store's forms ask for, ready to paste. Upload `dist/easement-<version>.zip` from `deno task pack`.
Edge Add-ons takes the same zip, images and text. Modeled on Tirekick's `store/LISTING.md`.

## Basics

- **Name:** Easement: Pin and Cite Municipal Codes (from the manifest; the interface itself says Easement). Publisher
  names (Municode, eCode360) stay out of the name and the icon and appear in the description as "works on".
- **Summary** (132 characters at most; this is the manifest's description, checked by `deno task pack`):
  Pin code sections side by side, copy clean citations, and copy zoning tables straight into Excel, right on Municode and eCode360.
- **Category:** Productivity (if the dashboard asks for a subcategory: Tools).
- **Language:** English (United States)
- **Privacy policy URL:** https://dabloonery.com/easement/privacy/ (the site's copy of `store/PRIVACY.md`, in the
  dabloonery/dabloonery.com repo at `easement/privacy/index.html`)
- **Homepage URL:** https://dabloonery.com/easement (set in the manifest; forwards to the Easement tab on dabloonery.com)
- **Support URL:** https://github.com/dabloonery/easement/issues. Also turn on the **Support** tab in the dashboard,
  since the privacy policy points people there.
- **Publisher display name:** dabloonery (same developer account as Tirekick). The contact email on the account is
  private: use the dabloonery.com address once it exists (**placeholder: `TODO@dabloonery.com`**).

## Description

Easement adds a few quiet buttons to municipal code pages on Municode and eCode360, for people who read zoning and
municipal codes all day: planners, land-use attorneys, architects, developers and students.

**Pin** any section to a drawer on the side of the page. Pins are grouped by city and code, and they stay put as you
move between cities, codes and tabs.

**Cite** copies a clean citation (city, code, section, title and link) and shows you exactly what it copied. Select
text first to quote it. Plain, Bluebook-style or Markdown.

**Copy for Excel** on any code table pastes straight into Excel, Google Sheets or Numbers with the columns lined up.
Title rows, merged cells and footnote markers are handled. The same button copies the table as Markdown or saves it
as CSV.

**Compare** two pinned sections side by side, with the word differences marked if you want them. Handy for checking
one city's rule against another's, or an old version against the current one.

**Copy all** your pins into Word or Google Docs with headings and tables intact, or download them as one Markdown file.

Everything stays in your browser. Easement has no account, no server and no analytics, and it sends nothing
anywhere. It only reads the code page you have open, and only to add its buttons and copy what you ask it to.

Works on library.municode.com and ecode360.com in Chrome, Edge, Brave and Vivaldi. Free and open source (Apache 2.0):
github.com/dabloonery/easement

Not affiliated with or endorsed by Municode or General Code (eCode360). Citations are a starting point: check them
against the official code before you file anything.

## Single purpose

Help people who read municipal codes on Municode and eCode360 keep, cite and copy the code sections and tables they
are reading.

## Permission justifications

| Permission | Why |
|---|---|
| `storage` | Keeps the sections the user pins and their settings (citation style, theme, drawer width) in this browser. Whether the drawer is open on a tab is kept in session storage and cleared when the browser closes. |
| `unlimitedStorage` | Pinned sections keep their text and tables, and zoning tables can be large. This lifts the 10 MB limit on that same local storage so pinning a long section can't fail. Nothing more is stored and nothing leaves the browser. |
| `contextMenus` | One right-click item, "Copy with citation", shown only on selected text on Municode and eCode360 pages. |
| `clipboardWrite` | Easement writes to the clipboard only when the user presses a copy button (Cite, Copy for Excel, Copy all) or chooses "Copy with citation". The permission lets the right-click item copy, since a menu click is not a click on the page. Easement never reads the clipboard. |
| Host: `https://library.municode.com/*`, `https://ecode360.com/*`, `https://*.ecode360.com/*` | The two code sites it works on. Its content script adds the Pin, Cite and Copy for Excel buttons and the pins drawer to code pages there, and reads the section the user pins or cites. It makes no requests to these sites and never reads any other site. |

**Content scripts and web-accessible resources:** the content script runs only on the three host patterns above. Its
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
2. `2-cite.png`: a quoted passage and the Cite receipt. "Cite copies a clean citation, and shows exactly what it copied."
3. `3-copy-for-excel.png`: a table after Copy for Excel, beside the same rows pasted into a plain spreadsheet (drawn
   from what Easement put on the clipboard). "Zoning tables go straight into Excel, columns lined up."
4. `4-compare.png`: two places' accessory dwelling unit rules compared, differences marked. "Compare two cities'
   rules side by side, word by word."

- **Small promo tile:** `store/promo-small.png` (440 × 280). **Marquee:** `store/promo-marquee.png` (1400 × 560;
  only needed to be featured).
- **Store icon:** the manifest's `icons/icon-128.png` (the ribbon fills 96 px of height with clear space around it).

To redraw after an interface change: `deno task store-art` (or `scripts/store-art.sh --no-capture` to reframe the
captures already in `store/screenshots/raw/`).

## Notes for the reviewer

Easement needs no account or setup. Open any code on Municode, for example
https://library.municode.com/tx/austin/codes/land_development_code, or any town's code on https://ecode360.com. Pin and Cite appear next to each section heading and Copy for Excel above each table.
Press Pin, then the § tab on the right edge (or Alt+Shift+P) opens the pins drawer. The toolbar icon opens a popup
with recent pins. Easement makes no network requests at all.

## Before you submit

- [ ] `deno task test` and `deno task e2e` pass, then `deno task pack`. Unzip `dist/easement-1.0.0.zip` into a folder,
      load it with Load unpacked, and try it on a real Municode page and a real eCode360 page (the tests use copies).
- [ ] Look through the four screenshots and two tiles; redraw if the interface changed.
- [ ] The privacy policy page at https://dabloonery.com/easement/privacy/ shows the 1.0.0 text in `store/PRIVACY.md`.
- [x] Clear the name. Checked 2026-12-04: USPTO Trademark Search has 6 marks containing "easement", all dead (none
      live in any class, none for software), and no Chrome Web Store item is named Easement. A quick search, not legal
      advice; repeat it right before submitting.
- [ ] Dashboard contact email: a dabloonery.com address (placeholder above).
