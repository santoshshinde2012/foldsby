<h1 align="center"><img src="icons/icon-128.png" width="44" height="44" align="absmiddle" alt="">Foldsby</h1>

<p align="center">
  <strong>Offline bookmark manager for Chrome</strong><br>
  Organize the bookmarks you already have. Find them by topic in Chrome’s address bar.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/foldsby-%C2%B7-smart-bookmarks/admlmeijmfpacbgdilicekeaeiaebool">
    <img src="docs/readme/chrome-web-store.png" width="170" height="48" alt="Install Foldsby from the Chrome Web Store">
  </a>
</p>

<p align="center">
  <a href="https://youtu.be/I6vfYjrCNis"><strong>Watch demo</strong></a> ·
  <a href="#organize-existing-bookmarks">Organize</a> ·
  <a href="#search-directly-in-chrome">Search</a> ·
  <a href="#install">Setup</a> ·
  <a href="docs/user-guide.md">Guide</a> ·
  <a href="docs/privacy.md">Privacy</a>
</p>

Foldsby reads Chrome’s bookmark tree on your device. It suggests clearer folder
names, groups related pages and uses your own keywords to find them again.
No import, account or model download is required.

> **On main** · The [latest source build](docs/development.md#install-from-source)
> includes mixed-folder previews and toolbar shortcuts. The Chrome Web Store
> button installs the published release. See [what changed](CHANGELOG.md#unreleased).

## Organize existing bookmarks

### Give folders clearer names

Right-click the Foldsby toolbar icon or open the library and choose
**Review folder names**. Foldsby looks for subjects shared by pages in a
folder and its subfolders. Here, two of the three pages in **New folder**
support the name **System Design**.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/preview-dark.png">
    <img src="docs/readme/preview-light.png" width="896" alt="Foldsby proposes System Design and Design Patterns for two folders. Each name and search keyword has its own checkbox.">
  </picture>
</p>

Select **Folder name** to rename an existing Chrome folder in place.
Select only **Add keywords** to improve local search while keeping its name.
**Review changes** shows the [before and after paths](docs/folders.md#review-folder-suggestions)
for every affected folder. **Apply selected** saves the changes you reviewed.

### Split a folder that covers several topics

In this example, **Developer** holds 13 bookmarks. Six developer portals and
two repositories have clear subjects. For the other five, Foldsby compares
titles and saved addresses with the folder’s purpose. A JavaScript article
about GitHub repositories belongs with the other articles, while a link to
a project belongs with the code.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="docs/diagrams/mixed-narrow.svg">
    <img src="docs/diagrams/mixed.svg" alt="The Developer folder goes from 13 direct bookmarks to six developer platforms, two code repositories, two tools and exports, and three articles and community pages.">
  </picture>
</p>

Choose **Group folders** from the same menu or the library. In **Mixed folders**,
select the groups that make sense to you. Choose **Review changes** to check
each title and destination.

<details>
<summary><strong>Preview the five proposed moves</strong></summary>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/mixed-dark.png">
    <img src="docs/readme/mixed-light.png" width="896" alt="Review changes shows five sample bookmarks moving from Developer into Developer tools &amp; exports and Articles &amp; community.">
  </picture>
</p>

</details>

**Move selected** creates the approved subfolders in Chrome. Unselected
bookmarks stay put. Choose **Undo** to return moved bookmarks to their
original positions.
[See how grouping works](docs/folders.md#organize-mixed-folders) or
[compare the evidence behind each group](docs/offline-engine.md#how-mixed-folders-are-grouped).

## Search directly in Chrome

Type `fb` in the address bar and press <kbd>Tab</kbd>. When **Foldsby** appears,
enter `system design`. A folder keyword can find **A guide to load balancing**
even when its title never mentions system design.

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

1. Open [Foldsby in the Chrome Web Store](https://chromewebstore.google.com/detail/foldsby-%C2%B7-smart-bookmarks/admlmeijmfpacbgdilicekeaeiaebool) in Chrome 116 or later.
2. Select **Add to Chrome**, review the permissions and choose **Add extension**.
3. On the welcome screen, choose **Agree and open library**.

Foldsby uses the bookmarks already in your Chrome profile. You can organize
and search them without importing anything or granting site access.

Save a page with <kbd>Ctrl+D</kbd> or <kbd>⌘D</kbd> as usual. Chrome keeps its
save dialog. When one folder stands out, Foldsby shows a
[toolbar suggestion](docs/user-guide.md#save-another-page) and learns from
your choice. Open the side panel with <kbd>Ctrl+Shift+Y</kbd> or
<kbd>⌘⇧Y</kbd> to search alongside the page.

[Keyboard shortcuts](docs/user-guide.md#keyboard-shortcuts) ·
[Linux keyboard tips](docs/user-guide.md#start-another-search-on-linux) ·
[Themes](docs/user-guide.md#appearance)

## How Foldsby works

Foldsby uses Chrome’s [Bookmarks API](https://developer.chrome.com/docs/extensions/reference/api/bookmarks)
to read folders and apply the edits you approve. The [address bar](https://developer.chrome.com/docs/extensions/reference/api/omnibox)
sends queries to Foldsby when you activate `fb`. Chrome handles other searches as usual.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="docs/diagrams/system-narrow.svg">
    <img src="docs/diagrams/system.svg" alt="Chrome supplies the bookmark tree, new saves and Foldsby address bar queries. Foldsby previews folder changes, suggests filing destinations and returns local matches.">
  </picture>
</p>

[All 12 diagrams](docs/diagrams/README.md) ·
[Architecture](docs/architecture.md) ·
[Save and Undo](docs/architecture.md#how-foldsby-handles-a-save) ·
[Search flow](docs/architecture.md#native-search) ·
[Local benchmark](docs/offline-engine.md#read-the-local-benchmark)

## What stays local

Foldsby indexes titles, URLs and folder paths on your device without opening
saved pages. It never uploads your bookmarks or keeps a search history.

- **Site access is optional.** Enable it for in-page folder suggestions. Capturing a page’s own description requires a separate opt-in.
- **Chrome controls sync.** Chrome may sync approved bookmark edits across devices. Opening a result visits the saved site.
- **Keep backups private.** Foldsby encrypts notes, tags, topics and folder keywords in your profile. [Exported backups](docs/user-guide.md#back-up-private-data) are unencrypted.

[Privacy policy](docs/privacy.md) · [Permissions](store/permissions.md)

## Development

Foldsby is a Manifest V3 extension built with TypeScript, React and Vite.
The [offline engine](docs/offline-engine.md) compares bookmark titles, sites
and folder paths to rank suggestions. Run the [local benchmark](docs/offline-engine.md#read-the-local-benchmark)
to see how often it predicts the folders you chose.

[Build and load Foldsby from source](docs/development.md#install-from-source)
with Node.js and pnpm. Run `pnpm check` for type checking, linting, unit tests,
formatting and a production build. [Browser tests](docs/development.md#browser-tests)
use disposable profiles.

[Development guide](docs/development.md) · [Benchmarks](docs/development.md#run-the-benchmarks) ·
[Release notes](CHANGELOG.md) · [Report an issue](https://github.com/santoshshinde2012/foldsby/issues)
