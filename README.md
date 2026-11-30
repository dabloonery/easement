# Easement

A browser extension for people who read municipal codes all day: planners, land-use attorneys,
architects, developers and students. It adds a few buttons to Municode and eCode360 pages:

- **Pin** any section to a drawer on the right. Pins stay put across cities, codes and tabs.
- **Cite** copies a clean citation. Select text first to quote it. Plain, Bluebook-style or Markdown.
- **Table buttons** copy any code table straight into Excel or as Markdown, or save it as CSV.
  Title rows, merged cells and footnote markers (`[12]`) are handled, so columns line up.
- **Compare** two pins side by side, with word-level differences marked if you want them.
- **Export** all pins as one Markdown file.

Nothing leaves your browser. There's no account, no analytics and no server.

Status: 0.1.0, not on the Chrome Web Store yet. Source: https://github.com/dabloonery/easement. Supported: Municode (library.municode.com) and
eCode360. American Legal Publishing is next.

## Try it

1. Open `chrome://extensions`, turn on Developer mode, press **Load unpacked**, and pick this folder.
2. Open any code on [Municode](https://library.municode.com) or [eCode360](https://ecode360.com).
3. Pin and Cite buttons appear next to each section heading. `Alt+Shift+P` opens your pins.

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
| `deno task pack` | Writes `dist/easement-<version>.zip` for the store |
| `python3 scripts/make-icons.py` | Redraws the toolbar icons from the bundled font |

See [AGENTS.md](AGENTS.md) for how the code fits together.

## Bugs and ideas

Open an issue at https://github.com/dabloonery/easement/issues. Say which site (Municode or
eCode360) and which code page, since most problems come from a site changing its markup.

## License

Apache 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Made by [dabloonery](https://dabloonery.com).
