# Develop and test Foldsby

[Install from source](../README.md#install) · [Browser tests](#browser-tests) · [Benchmarks](#run-the-benchmarks) · [Packaging](#package-foldsby-for-the-chrome-web-store)

Use Node.js 22.12 or later and pnpm 9.12.0. The repository’s `.nvmrc`
selects Node.js 24. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs TypeScript, ESLint, Vitest, Prettier and the production
build. To build the extension alone, run `pnpm build`. After rebuilding,
open `chrome://extensions` and select **Reload** on Foldsby’s card.

## Browser tests

Tests launch disposable Chromium profiles and create synthetic bookmarks.
Keep your personal Chrome profile separate. Install Chromium once while
online. The test suite blocks external requests.

```sh
pnpm exec playwright install chromium
pnpm e2e:portable
```

The portable suite skips tests that rely on a Linux profile for optional site
access or the Arabic interface. On Linux, `pnpm e2e` runs the complete
browser suite directly. On macOS and Windows, it runs the remaining
tests inside a Linux container with networking disabled.

The native keyboard test uses Docker on every platform. Cache the image
before going offline. The runner never pulls it automatically.

```sh
docker pull mcr.microsoft.com/playwright:v1.63.0-noble
pnpm e2e
pnpm e2e:native
```

Set `FOLDSBY_TEST_IMAGE` to use another cached Playwright image.
`pnpm e2e:native` uses Chrome’s real address bar and context menu in a
disposable display. It checks an editable miss, retained keyboard focus,
consecutive searches without a mouse click, pausing on the review row,
selected-text searches and the URL opened by **Enter**. It compares the
native bookmark tree before and after.

To check the browser’s own bookmark dialog, follow the separate
[manual shortcut test](native-test.md). It covers focus, filing and Undo.

The [typography test](../e2e/typography.spec.ts) checks that both Geist
subsets load from the extension offline, that the layout fits a narrow
panel and that theme changes reach an open popup. The [save tests](../e2e/save.spec.ts)
also check that closing the page card removes its temporary fonts.

The [dependency tests](../tests/boundaries.test.ts) check the production import
graph for cycles and keep view and storage code out of the ranking and
planning modules.

## Run the benchmarks

To reproduce the [local benchmark](offline-engine.md#read-the-local-benchmark) example with synthetic data, run
`pnpm exec vitest run src/bookmarks-local/folders/collection-analysis.test.ts`.

For a timing benchmark, run the following after installing Chromium. It
creates 1,000 synthetic bookmarks in 100 folders in a disposable profile,
reports five analysis times and their median, then checks that the tree and
local settings are unchanged. Compare results on the same machine.

```sh
pnpm build
pnpm exec playwright test e2e/cleanup.spec.ts --grep "benchmark analysis"
```

## Source map

| Source                                                                    | Responsibility                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [`src/bookmarks-local/`](../src/bookmarks-local/)                         | Library, toolbar review, service worker and in-page card           |
| [`src/bookmarks-local/folders/`](../src/bookmarks-local/folders/)         | Folder analysis, offline topic matching, cleanup previews and Undo |
| [`src/bookmarks-local/suggestions/`](../src/bookmarks-local/suggestions/) | Save-time ranking, filing review and learning from choices         |
| [`src/lib/bookmarks/`](../src/lib/bookmarks/)                             | Search, duplicate detection, bookmark moves and recovery           |
| [`src/shared/bookmarks.ts`](../src/shared/bookmarks.ts)                   | Topic matching and filing preferences                              |

## Package Foldsby for the Chrome Web Store

To reproduce the original 1.2.0 archives, use
the [1.2.0 source](https://github.com/santoshshinde2012/foldsby/tree/0cd6cd02300cf0710d7d7e058f7ef3e86a49fac1).
Development packages use a separate `-dev` suffix while the source version
remains 1.2.0. Review the new permission and update the translated listings before
choosing a new release version.

After `pnpm check`, run `python3 scripts/package-store.py` with Python 3.10
or later. The script checks the manifest, bundled assets and listing files
and creates two development archives.

| Archive                           | Purpose                                                                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `foldsby-1.2.0-dev.zip`           | Unzip and load in Chrome for testing. This build is for local review.                                                               |
| `foldsby-1.2.0-dev-store-kit.zip` | Extract and open `start.html` offline to review the 16 localized listings, five screenshots, privacy policy and permission answers. |

From the extracted kit, run `shasum -a 256 -c SHA256SUMS.txt` to verify
the files. Before submission, check that the [public privacy policy](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
matches the copy in the kit. See the [store guide](../store/) for the publisher checklist.

[Foldsby](../README.md) · [Architecture](architecture.md) · [Changelog](../CHANGELOG.md)
