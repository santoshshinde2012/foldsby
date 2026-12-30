<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/foldsby-dark.webp">
    <img src="docs/readme/foldsby.webp" width="100%" alt="Foldsby — Organize bookmarks. Search in Chrome.">
  </picture>
</h1>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="https://github.com/santoshshinde2012/foldsby/raw/main/docs/foldsby-native-search.mp4" title="Download the 31-second Chrome search demo">Demo (MP4)</a> ·
  <a href="docs/user-guide.md">Guide</a> ·
  <a href="docs/privacy.md">Privacy</a>
</p>

**Foldsby** is a Chrome extension that suggests clearer folder names, groups
related bookmarks and lets you search by topic from the address bar.
Analysis and search work offline, with no account or model download.

## Organize existing bookmarks

Open **Review folder names** in the library. In this example, Foldsby suggests
**System Design** for **New folder** and **Design Patterns** for **Misc**.
Two of the three pages in each folder support the suggested name.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/preview-dark.png">
    <img src="docs/readme/preview-light.png" width="100%" alt="Folder review with separate checkboxes for each proposed name and its search keywords">
  </picture>
</p>

Expand **Affected folder paths** to see the proposed structure. You can select
just the search keywords and keep the original names. Choose **Apply selected**
to save the checked items, or close the preview to leave everything unchanged.

Use [Group folders](docs/folders.md#group-folders-in-chrome) to bring related
folders under one parent. [Watch the walkthrough](docs/user-guide.md#watch-the-walkthrough).

## Search directly in Chrome

1. Focus the address bar with <kbd>Ctrl+L</kbd> or <kbd>⌘L</kbd> on Mac.
2. Type `fb`, press <kbd>Tab</kbd> and wait for **Foldsby** to appear.
3. Type `system design` or `design patterns`. Press <kbd>Enter</kbd> to open the first match, or choose **Review results in the side panel** to stay on the page.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/native-dark.png">
    <img src="docs/readme/native-light.png" width="100%" alt="Chrome’s address bar shows two System Design bookmarks, their folder and sites, and the option to review results in the side panel">
  </picture>
</p>

**Prefer to stay on the page?** In Foldsby mode, type `? system design` and
press <kbd>Enter</kbd> to open the side panel directly. Search works even if
you haven’t accepted any folder changes.

- **Search by topic.** In [My topics → Suggest topics](docs/user-guide.md#discover-topics-from-your-bookmarks), review **System Design** and its alias `system architecture`. Once saved, either phrase can find a guide to load balancing in that folder.
- **Search while reading.** Select text on a page, right-click and choose **Search bookmarks with Foldsby**.
- **Save as usual.** Press <kbd>Ctrl+D</kbd> or <kbd>⌘D</kbd>. Foldsby [suggests a folder](docs/user-guide.md#save-another-page) when it finds a clear match and learns from your choice.

## Install

Use **Chrome 116+**, **Node.js 22.12+** and **pnpm 9.12.0**. Building from
`main` gives you [features added since 1.2.0](CHANGELOG.md#unreleased),
including personal topics and selected-text search.

```sh
git clone https://github.com/santoshshinde2012/foldsby.git
cd foldsby
pnpm install --frozen-lockfile
pnpm build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the generated `foldsby/dist/` folder.
3. Choose **Agree and open library**. Pin Foldsby for quick access.

[Shortcuts](docs/user-guide.md#keyboard-shortcuts) ·
[Linux keyboard tips](docs/user-guide.md#start-another-search-on-linux) ·
[Themes](docs/user-guide.md#appearance)

## What stays local

Foldsby analyzes saved titles, URLs and folder paths without fetching pages.
You can search and organize without granting site access. Enable it if you
want suggestions on the page. Saving page descriptions takes a separate opt-in.

Chrome can sync approved bookmark changes. Opening a result visits the saved
site. Foldsby stores notes, tags, topics and folder keywords in this profile.
[Back up that data separately](docs/user-guide.md#back-up-private-data).

## Development

Run `pnpm check` for types, lint, unit tests, formatting and the build.
The [development guide](docs/development.md) covers offline browser tests,
disposable profiles and packaging. See [how the offline engine ranks suggestions](docs/offline-engine.md)
and [run the benchmarks](docs/development.md#run-the-benchmarks).

[Architecture](docs/architecture.md) ·
[Permissions](store/permissions.md) ·
[Issues](https://github.com/santoshshinde2012/foldsby/issues)
