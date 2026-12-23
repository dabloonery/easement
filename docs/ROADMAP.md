# Easement roadmap

What's next for Easement. Started 2026-12-10. Add new plans here as sections, not as new files.

## Where things stand

| Plan | State |
|---|---|
| Chrome Web Store | 1.0.0 live since 2026-12-09. New description sent for review 2026-12-10 |
| American Legal Publishing | In PR 13 (2026-12-23), opt-in, checked against saved pages from Albuquerque, NM; a live check is left |
| Citations to Zotero | Planned (2026-12-10). Step 1 needs nothing new; step 2 waits on Sieve's Zotero code |

## Ground rules

From [AGENTS.md](../AGENTS.md): only read the page the person is looking at, no crawling, background fetching or
publisher APIs, never get past a bot check, and nothing is sent anywhere. Plain Manifest V3, no build step, no
dependencies.

## Next

### American Legal Publishing

Add codelibrary.amlegal.com as a third site, following "Adding a publisher" in [AGENTS.md](../AGENTS.md): record the
markup, add an adapter with the date checked, add the host to the manifest and `HOSTS`, and add a trimmed fixture
with checks. One PR. Many cities that aren't on Municode or eCode360 are there.

It's opt-in (dabloonery, 2026-12-22): the site is an optional host permission, and the popup on an American Legal page
offers "Turn on for American Legal". Chrome switches an extension off for everyone after an update that adds a required
host, until each person accepts, so this way current users see nothing until they visit the site. `activeTab` lets the
popup see it's on American Legal, and `scripting` registers the content script once the site is allowed.

### Citations to Zotero

Law, planning and architecture students keep their sources in Zotero. Let them put pinned sections there.

1. **Export a file (no network).** A "Zotero (RIS)" choice beside Copy all's Markdown download writes one `.ris`
   file of the pins, each as a statute record: the section title, the code's name, the section number, the city
   and state, the link and the date read. Zotero, Mendeley, EndNote and Word all import it. It's a download, so the
   "nothing is sent anywhere" rule and `scripts/pack.mjs`'s network check stay as they are. Pure function in
   `lib/core.js` with unit tests. Small.
2. **Send straight to Zotero (local only).** Once Sieve's Zotero code lands, reuse it: a "Send to Zotero" button
   that hands the pins to the Zotero connector on the person's own computer (`127.0.0.1:23119`). Nothing leaves the
   computer, but it is a network call, so the same PR must allow that one local address in `scripts/pack.mjs`,
   add it as an optional host permission asked for on first use, and update `PRIVACY.md`, `store/PRIVACY.md` (and
   its copy on dabloonery.com), the About text and `store/LISTING.md`. Small once Sieve's part exists.

## Ideas, not planned

- **Archive a cited section (Wayback Machine).** Legal citations often add an archived copy, since codes change.
  But Municode pages are built by JavaScript and may not archive cleanly, and it would send links to archive.org,
  which breaks "nothing is sent anywhere". Check a few real Municode and eCode360 captures first.
