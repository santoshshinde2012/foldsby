<h1 align="center"><img src="icons/icon-128.png" width="44" height="44" align="absmiddle" alt="">Foldsby</h1>

<p align="center">
  <strong>Offline bookmark manager for Chrome</strong><br>
  Review folder suggestions and search by topic from the address bar.
</p>

<p align="center">
  <a href="https://youtu.be/I6vfYjrCNis"><strong>Watch demo</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="docs/user-guide.md">Guide</a> ·
  <a href="docs/privacy.md">Privacy</a>
</p>

## Organize existing bookmarks

In the [54-second walkthrough](docs/user-guide.md#watch-the-walkthrough),
**New folder** holds two system design articles and a guide to load balancing.
Foldsby suggests **System Design** as a clearer name and a search keyword.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/preview-dark.png">
    <img src="docs/readme/preview-light.png" width="100%" alt="Foldsby suggests System Design for New folder and Design Patterns for Misc, with separate checkboxes for each rename and keyword.">
  </picture>
</p>

Open **Review folder names** in the library to choose each change separately.
To keep your current folders, select only **Add keywords**. Pages in the
folder and its subfolders inherit the keyword when you choose **Apply selected**.

You can also [group related folders](docs/folders.md#group-folders-in-chrome)
under a shared parent. Compare the paths before moving anything, or close
the preview to leave Chrome unchanged.

## Search directly in Chrome

Type `fb` in the address bar and press <kbd>Tab</kbd>. When **Foldsby** appears,
enter `system design`. The keyword helps you find **A guide to load balancing**
even though the title never mentions system design.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/native-dark.png">
    <img src="docs/readme/native-light.png" width="100%" alt="Chrome lists saved System Design pages with their sites and folders, followed by an option to review matches in the side panel.">
  </picture>
</p>

- **Open a match.** Press <kbd>Enter</kbd> for the first result or use the arrow keys to pick another.
- **Compare results.** In Foldsby mode, enter `? design patterns` and press <kbd>Enter</kbd> to open the side panel.
- **Search while reading.** Select text, right-click and choose **Search bookmarks with Foldsby**.

You can search before accepting any suggestions. In [My topics](docs/user-guide.md#search-by-topic),
add an alias such as `system architecture` to find the same pages using your own terms.

## Install

Foldsby 1.3.0 is under review in the Chrome Web Store. To install from source,
use **Chrome 116+**, **Node.js 22.12+** and **pnpm 9.12.0**.

```sh
git clone https://github.com/santoshshinde2012/foldsby.git
cd foldsby
pnpm install --frozen-lockfile
pnpm build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the generated `foldsby/dist/` folder.
3. Choose **Agree and open library** to use the bookmarks already in this Chrome profile.

Save a page with <kbd>Ctrl+D</kbd> or <kbd>⌘D</kbd> as usual. When one folder
stands out, Foldsby [suggests it](docs/user-guide.md#save-another-page) and learns from your choice.

[Keyboard shortcuts](docs/user-guide.md#keyboard-shortcuts) ·
[Linux keyboard tips](docs/user-guide.md#start-another-search-on-linux) ·
[Themes](docs/user-guide.md#appearance)

## What stays local

Foldsby indexes titles, URLs and folder paths on your device without opening
saved pages. It never uploads your bookmarks or keeps a search history.
You don’t need an account or a model download.

- **Site access is optional.** Enable it for in-page folder suggestions. Capturing a page’s own description requires a separate opt-in.
- **Chrome controls sync.** Chrome may sync approved bookmark edits across devices. Opening a result visits the saved site.
- **Keep backups private.** Foldsby encrypts notes, tags, topics and folder keywords in your profile. [Exported backups](docs/user-guide.md#back-up-private-data) are unencrypted.

[Privacy policy](docs/privacy.md) · [Permissions](store/permissions.md)

## Development

Foldsby is a Manifest V3 extension built with TypeScript, React and Vite.
The [offline engine](docs/offline-engine.md) compares bookmark titles, sites
and folder paths to rank suggestions. Run the [local benchmark](docs/offline-engine.md#read-the-local-benchmark)
to see how often it predicts the folders you chose.

Run `pnpm check` for type checking, linting, unit tests, formatting and a
production build. The [development guide](docs/development.md) covers browser
tests with disposable profiles.

[Architecture](docs/architecture.md) · [Benchmarks](docs/development.md#run-the-benchmarks) ·
[Release notes](CHANGELOG.md#130) · [Report an issue](https://github.com/santoshshinde2012/foldsby/issues)
