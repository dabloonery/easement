# Easement

Easement is a browser extension for reading municipal and zoning codes. It adds a few buttons to code
pages on Municode and eCode360:

- The **Copy table** button on any code table copies it so it pastes straight into Excel, Sheets or Numbers. Title rows, merged
  cells and footnote markers (`[12]`) are handled, so columns line up. The same button's menu copies the
  table as Markdown or saves it as CSV.
- **Pin** any section to a drawer on the right, grouped by city and code. Pins stay put across cities,
  codes and tabs.
- The **Cite** button copies a clean citation and shows exactly what it copied. Select text first to quote it.
  Plain, Bluebook-style or Markdown.
- **Find** in the drawer searches the sections loaded on the page you're reading, plus your pins. Each
  hit shows the line it matched, with Pin and Cite buttons right there, and matches are marked on the page. It
  never loads other pages, so for the whole code use the site's own search.
- **Compare** two pins side by side, with word-level differences marked if you want them.
- **Copy all** pins as formatted text with headings and tables intact, or download them as one
  Markdown file.
- The **Copy citations** button copies just the citations, one per line in section order, for a table of authorities.
- **Back up** your pins to one file in Settings, and restore it here or on another computer. Restoring
  adds to your pins and never replaces one.

Your pins stay in your browser, and Easement doesn't send anything anywhere.

Status: 1.0.0, [on the Chrome Web Store](https://chromewebstore.google.com/detail/easement-pin-and-cite-mun/onmdmhdneegillpldngkhhjponoodnjf). Source: https://github.com/dabloonery/easement. Supported: Municode (library.municode.com),
eCode360 and, once you turn it on from the toolbar button, American Legal Publishing (codelibrary.amlegal.com).

## Try it

1. Open `chrome://extensions`, turn on Developer mode, press **Load unpacked**, and pick this folder.
2. Open any code on [Municode](https://library.municode.com) or [eCode360](https://ecode360.com).
3. Pin and Cite buttons appear next to each section heading, and a Copy table button above each table. `Alt+Shift+P`
   opens your pins.

## Ground rules

- Only reads the page the person is looking at. Never crawls, fetches other pages or calls the
  publishers' APIs.
- Never gets past a bot check. The live sites block headless browsers, so the browser tests run
  against trimmed copies of their markup (`tests/e2e/fixtures/`).

## Development

Plain Manifest V3: no build step and no dependencies. The folder loads unpacked as is.

| Command | What it does |
| --- | --- |
| `deno task test` | Unit tests for citations, tables and diff (`tests/core.test.js`) |
| `deno task e2e` | Loads the extension in headless Chrome and drives the fixture pages (needs Chrome and openssl) |
| `deno task pack` | Checks the package and writes `dist/easement-<version>.zip` for the store |
| `deno task store-art` | Redraws the store screenshots and promo tiles in `store/` (see `store/LISTING.md`) |
| `python3 scripts/make-icons.py` | Redraws the toolbar icons from `scripts/mark/mark.svg` and `scripts/mark/mark-16.svg` (needs cairosvg) |

GitHub Actions runs the unit tests, the browser tests and the pack check on every pull request.
Everything the Chrome Web Store asks for (listing text, permission notes, privacy policy, security review,
screenshots) is in [store/](store/).

See [AGENTS.md](AGENTS.md) for how the code fits together.

## Bugs and ideas

Open an issue at https://github.com/dabloonery/easement/issues. Say which site (Municode or
eCode360) and which code page, since most problems come from a site changing its markup.

## License

Apache 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Made by [dabloonery](https://dabloonery.com).
