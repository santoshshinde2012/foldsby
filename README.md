<p align="center">
  <img src="icons/icon-128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Foldsby</h1>

<p align="center">
  <strong>Find the right folder when you save. Find the page when you need it.</strong><br>
  A Chrome extension for your existing bookmarks. Works offline in 16 languages.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#organize-folders-and-improve-search">Organize folders</a> ·
  <a href="#how-the-offline-engine-works">Offline engine</a> ·
  <a href="docs/privacy.md">Privacy</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="store/">Store materials</a>
</p>

Press <kbd>Ctrl</kbd> + <kbd>D</kbd> or <kbd>⌘</kbd> + <kbd>D</kbd> as usual.
Foldsby looks at your folders and previous saves, suggests a destination and
explains why. **You decide whether the bookmark moves.** The card appears
in the saved page without taking focus. Clicking a card control can close
Chrome’s editor just like clicking anywhere else on the page.

![A folder suggestion on the page just saved in Chrome](docs/native-save.png)

## Install

You’ll need Chrome 116 or later, Node.js 22.12 or later and pnpm 9.12.0.

```sh
git clone https://github.com/santoshshinde2012/foldsby.git
cd foldsby
pnpm install --frozen-lockfile
pnpm build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select the **`dist/`** folder inside `foldsby`.
3. Read the welcome screen. Choose **Agree and open library** to enable Foldsby.
   **Not now** closes setup. You can return from the toolbar.
4. Pin **Foldsby · Smart Bookmarks** to open the library from the toolbar.
   To search from the address bar, type `fb`, press **Tab** and enter your query.

| Action                    | Windows and Linux | macOS          |
| ------------------------- | ----------------- | -------------- |
| Save a bookmark in Chrome | Ctrl+D            | ⌘D             |
| Open the Foldsby library  | Alt+Shift+F       | Option+Shift+F |
| Open the side panel       | Ctrl+Shift+Y      | ⌘+Shift+Y      |

If a shortcut is already in use or remains unassigned after an update,
choose a free combination in `chrome://extensions/shortcuts`.

For an in-page card or optional page descriptions, allow site access from
Settings. Toolbar, library, side panel and address-bar search work without it.
After rebuilding, select **Reload** on Foldsby’s card in `chrome://extensions`.

## Try it

Save two different pages from one site in **Research**. Now save a third page
from that site in **Inbox**. If **Research** is the clear match, Foldsby will
suggest it. If the evidence is weak or two folders tie, it stays quiet.
Create a third folder, such as **Reading**, to try **Choose another folder**.
That option appears when there’s another eligible destination.

| Your choice               | What happens                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Move here**             | Move the bookmark to the suggested folder.                                                                     |
| **Choose another folder** | Pick a different path, then confirm **Move to folder**. Foldsby learns your choice on this device.             |
| **Keep here**             | Leave the bookmark in place and teach Foldsby to prefer the current folder if it’s a named folder you created. |
| **×**                     | Dismiss the suggestion without teaching a preference.                                                          |
| **Undo**                  | Restore the bookmark’s previous position and reverse what Foldsby learned from the move.                       |

Missed the card? Click the **1** on the toolbar icon to review the latest
suggestion. In **Settings → Preferences**, turn off **Show in-page suggestions** for toolbar and library
review only. Turn off **Suggest folders on save** to stop both new-save
suggestions and learning from Chrome’s folder changes.

## Organize folders and improve search

Choose a review based on what you want to organize. Opening a review
leaves your Chrome bookmarks untouched and never loads the saved pages.

| Where to start                    | What you can review                                                      | What starts selected                                   |
| --------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| **Settings → Review suggestions** | Folder names, parent folders and search keywords                         | All proposed edits except those based on one bookmark. |
| **Settings → Review cleanup**     | Similar folders, one-bookmark collections, topic ideas and empty folders | Nothing. Topic ideas are read-only.                    |
| **Review filing** in the library  | A better existing folder for an older bookmark                           | You review each move individually.                     |

### Review folder suggestions

Suppose **New folder** holds five React pages and you already have a
**Development** folder. Foldsby can suggest the name **React**, move the
folder under **Development** and add keywords such as `hooks` and `Front End`.

![Reviewing proposed folder names, parent folders and search keywords](store/screenshots/04-folder-suggestions.png)

1. Open **Settings → Review suggestions**. Check the supporting pages and
   expand **Affected folder paths** to see where nested folders will end up.
2. Select the changes you want. You can accept keywords while keeping a
   folder’s name and location. Choose **Edit first** to adjust the proposal.
3. Choose **Apply selected**. Review the result and choose **Undo** or
   **Keep changes** before closing the confirmation.

### How the offline engine works

Foldsby compares saved titles, site names, folder paths and keywords on
your device. The folder scan covers the whole library, even during a
filtered search. It counts distinct pages so that tracking copies of the
same link cannot establish a pattern by themselves.

To replace a generic name, a topic needs at least two distinct pages and
support from at least two thirds of the eligible pages in that folder.
A generic parent such as **Links** keeps its name when it has subfolders.
Foldsby suggests a move only when there’s a clear destination.

| What you already have                                      | What Foldsby can suggest                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A folder called **XD** with several Adobe XD pages         | Expand the name to **Adobe XD** and add terms such as `prototyping` and `interface design`.    |
| **Vue3** and **Vue** side by side in a learning collection | Rename **Vue3** to **Vue 3** and move it under **Vue**, keeping any nested examples together.  |
| **React Form Validation** beside **React**                 | Suggest **React / Form Validation**. Skipping the move also skips the shorter name.            |
| Technical Q&A and an existing **Documentation** folder     | Group verified reference material under **Documentation**. Ambiguous destinations are skipped. |

**One-bookmark exception.** If a folder has a short uppercase brand name,
Foldsby can check it against the saved title and landing page address.
For example, if a folder called **ACME** holds a matching insurance
homepage, Foldsby can suggest **ACME Insurance** and terms such as `coverage`, `policies` and
`claims`. Both fields start unchecked. Choosing just the keywords helps
you find the page without renaming or moving the folder. Existing keywords
and learned destinations are protected.

### Review folder cleanup

Open **Settings → Review cleanup** with no pending edits. The review shows
current paths, bookmark counts and the reason for each suggestion.

![Reviewing similar folders without editing bookmarks](docs/cleanup.png)

| Group                | What to look for                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Similar folders**  | Equivalent sibling names such as **Docs** and **Documentation**, overlapping saved pages, or related collections that could share a new home. |
| **One bookmark**     | A good existing destination for a lone page, or a new collection for related pages from different sites.                                      |
| **Suggested topics** | A possible subject for a one-bookmark folder that still has no proposed destination. The count includes only folders with a suggestion.       |
| **Empty folders**    | Only folders without bookmarks **and** without subfolders. Keep any you plan to use again.                                                    |

Start with an empty selection. Check individual suggestions or choose
**Select visible** to include just the rows on screen. Changing the filter
or group clears your selection. Expand the summary to check the paths,
bookmark count and folders to remove. **Suggested topics** is read-only.

Choose **Apply selected**. Removing any folder requires a second confirmation.
Return to **Review cleanup** in the same browser session to **Undo** the
batch or **Keep changes**. If you moved a bookmark in Chrome afterward,
Foldsby refuses to overwrite the newer location.

Foldsby keeps folders with their own search keywords in place. They can
still be suggested as destinations. Learned destinations and managed folders
are protected. Reopen Settings after changes in Chrome to refresh the review.

#### How one-bookmark suggestions work

Suppose you saved **Container orchestration basics** in **Links**. The
page path includes `kubernetes` and you tagged **Reference shelf** with
`kubernetes, orchestration`. Foldsby can suggest **Reference shelf** even if
it’s empty. The card shows **Page title**, **URL path** and **Search keywords**
as the clues. You can review these suggestions without opening saved pages.

When a bookmark has no clear destination, Foldsby looks for related
one-bookmark folders under the same parent and in the same Chrome sync
scope. It checks specific subjects first. A Vue guide and an Angular guide,
for example, can share **Front End**. Matching site homepages can share
**Site shortcuts** when the title, folder name and website agree.

The engine can also pair **different but related subjects** when independent
sites support the connection. These are the five built-in collections for
that final check.

| Example subjects                  | Suggested collection      |
| --------------------------------- | ------------------------- |
| Software design and web security  | **Software engineering**  |
| Productivity and time off         | **Time management**       |
| Email marketing and web analytics | **Marketing & analytics** |
| Video playback and entertainment  | **Video & entertainment** |
| Hosted apps and staging sites     | **Web deployments**       |

Review every path on the card. Accepting a collection puts all listed
folders under a new parent. Each bookmark stays in its original folder.
If the evidence is weak or conflicting, Foldsby can leave the folders
separate and show a topic for review.

#### Review a topic without moving a bookmark

Open **Suggested topics** to see what a lone page might be about. For
example, **Aperture and shutter speed** can suggest **Photography** without
a photography folder or a second bookmark. Each card lists its clues. You
can filter larger reviews by folder path or suggested topic.

Foldsby compares related words, recognized websites and recurring patterns
in nearby folders. Its built-in vocabulary is primarily English. When the
clues are weak or conflict, the card says **Needs more evidence**. Use a
helpful suggestion as a search keyword in **Folders & search** if you wish.
Reviewing the card leaves search keywords and bookmark locations unchanged.

### Edit folders yourself

![Editing the search context for a folder](store/screenshots/02-folder-context.png)

Open **Settings → Folders & search**. Select any editable folder, change its
name or parent, or add up to 300 characters of keywords. Try adding
`weekend routes` to **Travel**. That search now includes bookmarks in
**Travel / Italy**, even if their titles never use those words. Clearing the
field removes the keywords. Keywords follow the folder when you move it.

**Bulk rename** applies to all matching folders, including matches beyond
the first screen. Filter first to narrow the selection. Clean up spacing,
capitalize words or switch to lowercase. Capitalizing also turns underscores
into spaces. The preview shows changes to nested paths before you approve.

Both workflows change real Chrome folders. Chrome may sync those changes.
Built-in and managed folders are protected. Foldsby checks for cycles, new
sibling name conflicts and outdated previews. You can undo the batch while
the confirmation remains open. If another edit intervenes, Foldsby may
decline to undo it. Only **Review cleanup** offers folder removals and merges.

## Rediscover your bookmarks

![The Foldsby library with bookmark search and folder navigation](docs/library.png)

- **Search by what you remember.** Search titles, notes, tags, sites, folders
  and URLs. Try `javascript` to find “ES6 handbook”, a one-character typo on a
  longer word, or add `last week` to favor recent saves. Select a folder to
  include its subfolders. Sort by relevance, date, title or domain, and filter
  by tag, untagged pages, or saves older than six months.
- **Follow a topic.** Open **Related bookmarks** to find pages with distinctive
  words in common. **Suggested searches** highlights recurring topics and
  sites in recent saves.
- **Add context.** Write a searchable note about why a page mattered. Use
  **With notes** to find it later.
- **Review duplicates.** [Compare copies](docs/duplicates.png) of the same
  page, including links with different tracking parameters. Foldsby checks
  the retained copy again before deletion. You can undo the latest deletion
  or batch within the browser session.

### Keep folders populated

**Review filing** considers all bookmarks in a source folder, even if a
filter shows only some of them. It keeps at least one bookmark in each
populated user folder or its subfolders and checks the live tree again
before an approved move. To consolidate a one-bookmark folder and retire
the empty source, use **Settings → Review cleanup**.

- **Manual moves** show which folders would lose their last bookmark.
  **Bulk moves** require confirmation for those paths.
- **Folder suggestions** preserve a populated branch when moving subfolders.
  **Cleanup** keeps the last child if removing it would leave its parent empty.

Foldsby keeps one move available for Undo for up to seven days within the
current browser session. Restarting Chrome or reloading the extension ends
that window. Confirm **Keep move** when you’re done.

## How it stays local

Foldsby ranks matches using bookmark data and your previous choices. It
analyzes the library without fetching saved pages or sending bookmark data
to a server. It needs no account, API key or model download. Notes, search
context and filing preferences are encrypted in this browser profile.

Opening a link visits its destination. Chrome can independently sync
bookmarks and edits across devices. For a device-only library, turn off
bookmark sync in Chrome.

### Back up private data

**Export backup** saves notes, tags, page descriptions, folder keywords and
filing preferences as **unencrypted JSON**. Store the file securely. Use
Chrome’s own bookmark export to save your bookmark tree separately.

**Import backup** checks the file and its destinations before asking to
replace private data. Foldsby checks again when you confirm. If several
bookmarks or folders could match, resolve those duplicates first. Keep
a recent backup until you have checked the restored library.

Read [Privacy and permissions](docs/privacy.md) for storage details and
controls, or [Architecture](docs/architecture.md) to follow a save through
the extension.

## Development

```sh
pnpm check
pnpm exec playwright install chromium
pnpm e2e
```

The browser tests load the built extension in disposable offline Chromium
profiles. They create synthetic bookmarks through Chrome’s API and block
external requests. Linux runs the full suite directly. On macOS and Windows,
the optional site access and Arabic interface tests use Linux Chromium in
Docker with networking disabled. Cache the Playwright image before going
offline. The test runner never pulls an image.

```sh
docker pull mcr.microsoft.com/playwright:v1.63.0-noble
```

Use `FOLDSBY_TEST_IMAGE` to select another cached Playwright image.
`pnpm e2e:portable` runs only the tests that work without a Linux profile.
The [native shortcut test](docs/native-test.md) also checks the browser’s own
dialog, focus and filing behavior in a temporary profile.

| Source                                                                 | Responsibility                                                     |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [`src/bookmarks-local/`](src/bookmarks-local/)                         | Library, toolbar review, service worker and in-page card           |
| [`src/bookmarks-local/folders/`](src/bookmarks-local/folders/)         | Folder analysis, offline topic matching, cleanup previews and Undo |
| [`src/bookmarks-local/suggestions/`](src/bookmarks-local/suggestions/) | Save-time ranking, filing review and learning from choices         |
| [`src/lib/bookmarks/`](src/lib/bookmarks/)                             | Search, duplicate detection, bookmark moves and recovery           |
| [`src/shared/bookmarks.ts`](src/shared/bookmarks.ts)                   | Topic matching and filing preferences                              |

## Package Foldsby for the Chrome Web Store

After `pnpm check`, run `python3 scripts/package-store.py` with Python 3.10
or later. The script creates the extension ZIP and a separate kit with the
listing, screenshots and review instructions. Upload only the extension ZIP.
See the [store guide](store/) for the submission checklist.
