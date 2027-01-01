# Develop and test Foldsby

[Install from source](#install-from-source) · [Browser tests](#browser-tests) · [Benchmarks](#run-the-benchmarks) · [Packaging](#package-foldsby-for-the-chrome-web-store)

## Install from source

Use Chrome 116 or later, Node.js 22.12 or later and pnpm 9.12.0.
The repository’s `.nvmrc` selects Node.js 24.

```sh
git clone https://github.com/santoshshinde2012/foldsby.git
cd foldsby
pnpm install --frozen-lockfile
pnpm build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the generated `foldsby/dist/` folder.
3. Choose **Agree and open library** on the welcome screen.

After rebuilding, select **Reload** on Foldsby’s card in `chrome://extensions`.
Run `pnpm check` from the repository root for TypeScript, ESLint, Vitest,
Prettier and the production build.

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

## Update the architecture diagrams

Edit the layouts in [diagrams.mjs](../scripts/diagrams.mjs). The shared
[drawing helpers](../scripts/diagram-ink.mjs) set type, line weights and
colors. Run these commands from the repository root with Node.js.

```sh
node scripts/diagrams.mjs
node scripts/diagrams.mjs --check
```

Commit the [generated SVG files](diagrams/) alongside their source. Each
figure has a wide layout and a narrow layout for small screens. The SVG
selects its own light or dark colors. Keep the alt text and nearby example
in the guide consistent with both layouts.

## Package Foldsby for the Chrome Web Store

To reproduce the original 1.2.0 archives, use
the [1.2.0 source](https://github.com/santoshshinde2012/foldsby/tree/0cd6cd02300cf0710d7d7e058f7ef3e86a49fac1).

For the 1.4.0 candidate, run `pnpm check` and then
`python3 scripts/package-store.py` with Python 3.10 or later. The script
validates the manifest, localized metadata, disclosure fields and artwork.
The demo, poster and captions in `store/demo/` ship only in the review kit.

| Archive                       | Purpose                                                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `foldsby-1.4.0.zip`           | Extract for local testing. Upload the original ZIP after publisher approval.                                         |
| `foldsby-1.4.0-store-kit.zip` | Extract and open `start.html` offline to review listings, screenshots, video, privacy policy and permission answers. |

From the extracted kit, run `shasum -a 256 -c SHA256SUMS.txt` to verify
the files. Before submission, check that the [public privacy policy](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
matches the copy in the kit. See the [store guide](../store/) for the publisher checklist.

[Foldsby](../README.md) · [Architecture](architecture.md) · [Changelog](../CHANGELOG.md)
