<p align="center">
  <img src="icons/icon-128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Foldsby</h1>

<p align="center">
  <strong>Organize the bookmarks you have. Find them in your own words.</strong><br>
  A Chrome extension for your existing bookmarks. Works offline in 16 languages.
</p>

<p align="center">
  <a href="#watch-the-demo">Watch the demo</a> ·
  <a href="#install">Install</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#organize-folders-and-improve-search">Organize folders</a> ·
  <a href="#how-the-offline-engine-works">Offline engine</a> ·
  <a href="#read-the-local-benchmark">Benchmark</a> ·
  <a href="docs/privacy.md">Privacy</a> ·
  <a href="#development">Development</a>
</p>

Where did you save that guide to load balancing? **New folder** and
**Misc** offer few clues. Foldsby can suggest **System Design** and
**Design Patterns**, show the evidence and preview the paths. You decide
which names and keywords to keep. Search also works before you change anything.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/organize-dark.png">
  <img src="docs/organize-home.png" alt="Foldsby library with folder reviews, My topics, and searchable keywords on individual bookmarks">
</picture>

## Watch the demo

**[Watch the captioned walkthrough (MP4, 1 min 21 sec)](docs/foldsby-tour.mp4)** · [Read the captions](docs/foldsby-tour.srt)

The recording uses the [development build](#install) in a disposable
Chrome for Testing profile with networking disabled. It shows features
added after the 1.2.0 package. The recordings and their companion examples
show an earlier layout. See [Screenshots](#screenshots) and
[Search directly in Chrome](#search-directly-in-chrome) for the current interface.

| Time  | Step                                                   | What happens                                                                                                          |
| ----- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| 00:07 | **1 · [Organize](#review-folder-suggestions)**         | Review two folder names, expand the affected paths and apply the changes.                                             |
| 00:27 | Check Chrome                                           | Open the same folders in Chrome’s Bookmark Manager. All eight bookmarks keep their IDs, addresses and parent folders. |
| 00:34 | **2 · [Search](#discover-topics-from-your-bookmarks)** | Select **System Design** and **Design Patterns** in **My topics**, review the matching pages and save the topic map.  |
| 00:51 | Find the guide                                         | Search for `system design`. The guide to load balancing matches through its folder.                                   |
| 00:59 | Try an alias                                           | `system architecture` finds the same four bookmarks.                                                                  |
| 01:07 | Switch topics                                          | `design pattern` finds the other four, including Observer and Factory Method.                                         |

<details>
<summary>See the folder preview and the local search results</summary>

![Folder review shows both proposed names and the affected paths before approval](docs/design-paths.png)

![Find bookmarks shows the Observer and Factory Method guides for the singular query design pattern](docs/design-pattern-search.png)

</details>

### What Chrome handles

Chrome stores the bookmarks. Foldsby [reads the native tree](src/lib/bookmarks/manager.ts)
and uses [Chrome’s bookmark APIs](src/bookmarks-local/folders/refactor.ts)
for approved renames and moves. Chrome can sync those changes according to
your browser settings.

### Search directly in Chrome

**[Watch native Chrome search (31 seconds)](docs/foldsby-native-search.mp4)** · [Read the captions](docs/foldsby-native-search.srt)

After setup, you can search your existing bookmarks without opening the library.
These shortcuts use Foldsby’s local index, including folder context and personal topics.

| Where you are        | How to search                                                                                                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome’s address bar | Press **⌘L** on Mac or **Ctrl+L** on Windows and Linux. Type `fb` and press **Tab**. Once **Foldsby** appears, try `system design` or `decorator`. Press **Enter** for the first match or use the arrow keys to pick another. |
| Reading a page       | Select **Decorator Design Pattern**, right-click and choose **Search bookmarks with Foldsby**. Matching bookmarks open in Chrome’s side panel beside the page. Change or clear the query there.                               |

When several bookmarks match, choose **Review results in the side panel** to
compare them without leaving the page. In Foldsby keyword mode, start with
`? ` to go straight to the panel. For example, enter `? system design`.
If nothing matches, **Enter** carries your query into the side panel.
Use **Ctrl+A** or **⌘A** in its search field to replace the query.
**Show all bookmarks** clears the search, folder scope and tag or date filters.

**Start another search from the Linux side panel**

1. Press **F6** to move focus out of the panel, then **Ctrl+L** to select the address bar.
2. Type `fb`, press **Tab** and wait for **Foldsby** to appear.
3. Type `system design`. Choose **Review results in the side panel** to compare
   the matches or press **Enter** to open the first saved page.

Some Linux builds of Chrome select the address bar on **Ctrl+L** while the
panel still receives typing. If this happens, Foldsby protects your existing
query and highlights the shortcut. Use **F6**, then **Ctrl+L** to continue in
Chrome, or **Esc** to edit the original search. Chrome controls keyboard focus.

![A System Design search in Chrome’s side panel with the F6 and Ctrl+L keyboard hint](docs/native-panel-keys.png)

<details>
<summary>See the address bar and side panel in Chrome for Testing</summary>

These captures use five sample bookmarks and a local reading page with networking disabled.

![The Chrome address bar shows two System Design bookmarks with their saved folders and sites](docs/native-address-bar.png)

![Selecting Decorator Design Pattern leaves the article visible alongside matching bookmarks](docs/native-selection.png)

</details>

[Chrome’s keyword mode](https://developer.chrome.com/docs/extensions/reference/api/omnibox)
lets Foldsby highlight matches and show their folders and sites. Chrome handles ordinary
address-bar input as usual. Its built-in [`@bookmarks` shortcut](https://support.google.com/chrome/answer/188842)
and Bookmark Manager keep their standard search. Foldsby search works
offline. Opening a saved website can use the network.

Exact titles and matching domains take priority over incidental mentions.
In the library, paste a web address to search the saved site and path. The
address bar opens an explicit URL only if it is saved. Foldsby checks the
native bookmark ID and URL again when you press Enter.

The development build adds the `contextMenus` permission for
[selected-text search](src/bookmarks-local/selection-search.ts). Only choosing
the command passes your selection to Foldsby. It uses up to 200 characters
without writing the query to storage or adding it to a URL. No site access
is needed. This search leaves the page and your bookmarks unchanged.

## What’s new in Foldsby 1.2.0

Open **Settings → Review cleanup** to explore your library offline.
The preview leaves your bookmarks in place and never opens the saved pages.

- **[Compare folder paths](#group-folders-in-chrome).** In **Chrome folders**,
  review the analysis, choose groups and compare each move before approving
  it. You can undo the batch in the same browser session.
- **[Find related pages without moving them](#find-related-folders-across-the-library).**
  Give several folders a shared keyword with **Smart collections**. Search
  for `collection:Visual arts` to find their contents across the library.
- **[Check the local benchmark](#read-the-local-benchmark).** See how often
  site and topic clues predict your past folder choices compared with
  site matching alone. Both methods use the same sample.
- **[See the refreshed interface](#screenshots).** The popup, library, side
  panel, settings and in-page card use locally bundled Geist fonts.

Version 1.2.0 adds no permissions. See the [privacy policy](docs/privacy.md)
for what stays in your browser and how to control optional site access.

[Changelog](CHANGELOG.md) · [Architecture](docs/architecture.md) · [Chrome Web Store materials](store/)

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

For on-page suggestions, choose **Settings → Preferences → Allow site access**.
Saving a page’s description and keywords requires a separate opt-in.
Toolbar, library, side panel, right-click and address-bar search work without site access.
After rebuilding, select **Reload** on Foldsby’s card in `chrome://extensions`.

## Screenshots

Search stays in the same place as you move between browsing and searching.
Open **Filters** to show tags and date options. The keyboard icon beside
search opens a guide to shortcuts and Chrome’s address bar.

The **save popup** explains a suggestion and lets you add a note or tags.
The **side panel** keeps search, folders and filters beside the current page.

<table>
  <thead>
    <tr>
      <th width="50%">Save popup</th>
      <th width="50%">Side panel</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/save-popup-dark.png">
          <img src="docs/save-popup.png" alt="Foldsby suggests Design Patterns for the new Decorator bookmark, with a note and two tags ready to save">
        </picture>
      </td>
      <td>
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/side-panel-dark.png">
          <img src="docs/side-panel.png" alt="Searching for design pattern in the side panel highlights matching words and folder names">
        </picture>
      </td>
    </tr>
  </tbody>
</table>

The library, settings, popup, side panel and in-page card share **Geist**
typography, indigo controls and visible keyboard focus. Both variable font
files (Latin and Latin Extended) ship [inside the extension](src/ui/fonts/)
under the [SIL Open Font License](src/ui/fonts/OFL.txt). Other scripts use
fonts already on your device. No font or icon downloads are needed.

Choose **Light**, **Dark** or **Auto** in the library. The side panel
and save popup follow that choice. The in-page card follows your system
theme and leaves the site’s typography alone.

These screenshots use sample bookmarks in disposable Chromium profiles.
See the [full library](#rediscover-your-bookmarks), [folder settings](#edit-folders-yourself)
and [before-and-after review](#group-folders-in-chrome).

## Try it

1. Open **All bookmarks → Review folder names** to inspect name, location and keyword suggestions. Expand **Affected folder paths** to see the proposed tree. Closing the review leaves Chrome unchanged.
2. Choose **Group folders** to see library counts and, where enough evidence exists, a local prediction benchmark and suggested groups. Select groups to compare paths before making any changes.
3. Open **My topics → Suggest topics**. Choose relevant topics, inspect the matching bookmarks and review the hierarchy. You can also define a topic, alias or broader subject yourself.
4. Open **Bookmark context** on a saved page. Review its keywords and add a topic or tag. Try a search for an alias or a broader subject.

Start typing in **All bookmarks** to focus on search. Open **Organize your
library** to reach the folder and topic tools without losing your query.
Clear the search to return to the three organization tools. The narrow side panel
keeps these tools under **Organize your library**.

In the folder list, use the arrows to collapse or expand branches. With
more than 12 folders, **Filter folders** searches complete paths and finds
folders inside collapsed branches. Selecting a match reveals its branch.

Hover over a bookmark or focus it with the keyboard to reveal additional
actions. Click the site initial to select pages for a bulk action. Use the
sparkles button to edit **Bookmark context**. In a narrow panel, open
**More actions** for notes, related bookmarks and moving a page.

### Save another page

Press <kbd>Ctrl</kbd> + <kbd>D</kbd> or <kbd>⌘</kbd> + <kbd>D</kbd> as usual.
Foldsby checks where you’ve saved similar pages. When one folder stands out,
it suggests that folder and explains why. **You decide whether to move the bookmark.**

![Chrome’s bookmark editor keeps focus while Foldsby suggests moving Decorator Design Pattern from Inbox to Design Patterns](docs/native-save.png)

With optional site access, the card appears on supported pages without
taking focus. Clicking it can close Chrome’s editor, just like clicking
elsewhere on the page. You can also review a suggestion from the toolbar
or library without granting site access.

Save two different pages from one site in **Travel**. Now save a third page
from that site in **Inbox**. If **Travel** is the clear match, Foldsby will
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
suggestion. In **Settings → Preferences**, turn off **Show in-page suggestions**
for toolbar and library review only. Turn off **Suggest folders on save** to
stop both new-save suggestions and learning from Chrome’s folder changes.

<details>
<summary>See suggestion, learning and site access preferences</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/preferences-dark.png">
  <img src="docs/preferences.png" alt="Preferences for folder suggestions, in-page cards, learning from choices and optional page descriptions">
</picture>

</details>

## Organize folders and improve search

Choose a review based on what you want to organize. Opening a review
leaves your Chrome bookmarks untouched and never loads the saved pages.

| Where to start                   | What you can review                                         | What starts selected                                         |
| -------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| **Review folder names**          | Folder names, parent folders and search keywords            | Edits based on one page or a personal topic start unchecked. |
| **Group folders**                | Similar folders, collections, topic ideas and empty folders | Nothing. Review each group before approval.                  |
| **Review filing** in the library | A better existing folder for an older bookmark              | You review each move individually.                           |

### Discover topics from your bookmarks

**My topics → Suggest topics** starts automatic ontology generation. An
ontology is a map of the names you use, their aliases and how subjects fit
together. It lives in Foldsby, separately from your Chrome folders. One
bookmark can match several topics without duplicating the link.

For example, selecting **Redux** can include this entire path. Searching
for `ReactJS`, an alias of **React**, then finds the Redux guide.

**Software engineering → Web development → Frontend → React → Redux**

**System Design** and **Design Patterns** are separate topics under
**Software design**. `System architecture` is an alias for the first,
and `Design pattern` for the second. A broader search for `software design`
can find both. Existing personal aliases keep their meaning. If you already
assigned one of those names to a different topic, edit it in **My topics**
before requesting new suggestions.

![The Suggested topics preview includes Redux and its parents, matching page counts and aliases](docs/organize-auto-topics.png)

1. Filter by name, alias or parent. Every suggestion starts unchecked.
2. Select a child to include its parents. Deselecting a parent also clears
   its selected descendants.
3. Choose **Review changes**. Expand **Matching pages** to inspect the
   titles and folders for a topic.
4. Choose **Back** to adjust the draft or **Save changes** to add the topics
   to your local vocabulary. Saving leaves the Chrome folder tree and link
   tags untouched. Existing topic names and aliases take priority.

The coverage count includes your saved topics and the proposed additions.
Each matching bookmark counts once, even when multiple branches match.
The [local benchmark](#read-the-local-benchmark) tests folder predictions separately.

### Automatic search context

Open **Bookmark context** to see suggested keywords for a saved page. If a
bookmark has no direct personal topic match, Foldsby can infer a subject,
page role or resource type from its saved details. Try these quoted searches.

| Search                                | Example of a match  | Evidence                                                      |
| ------------------------------------- | ------------------- | ------------------------------------------------------------- |
| `"Web interface"`                     | Orchard - Front End | A short title ending in Front End on an eligible IPv4 address |
| `"Application programming interface"` | Orchard API         | A short API title on an eligible IPv4 address                 |
| `"Server side"`                       | Orchard - Back End  | A matching Back End label on an eligible IPv4 address         |
| `"Chrome diagnostics"`                | Inspect devices     | A supported Chrome inspection tool                            |
| `"Storefront"`                        | Shop-Petal          | A shop homepage whose title agrees with the domain            |

![Bookmark context shows the inferred Web interface keyword for Orchard - Front End and an empty Tags field](docs/organize-context.png)

A broad hint like `Local files` or `Private network` describes a resource.
Use a note or tag to record why you saved it. Inferred keywords stay in memory.
They never become personal tags, change titles or influence folder moves.

### Define your own topics

Suppose your library has a **Design** folder and a **New folder** with
three pages about lettering. In **My topics**, create **Design** with
the alias `Creative arts`. Create **Lettering** with the aliases
`Calligraphy, Brushwork` and select **Design** as its broader topic.

![My topics shows the Lettering aliases and Design as the broader topic](docs/organize-topics.png)

- **Review structure.** When a clear majority of distinct pages supports
  Lettering, Foldsby can propose **New folder → Design / Lettering**.
  A name, a move and a local keyword can be selected independently. The personal
  topic requires at least two distinct pages, at least two thirds of eligible
  pages and a unique winner. Its parent must be a single matching sibling
  folder in the same Chrome sync scope. Defining a topic creates no Chrome folders.
- **Describe a folder.** Select the folder, open **Search context**, pick
  **Add a topic** and review the change. Its bookmarks and subfolders inherit
  the keyword. This can organize search without changing a single Chrome path.
- **Describe one link.** Use **Bookmark context → Add a topic** to save the
  label as a tag. The note button lets you record why you saved that specific
  link. Automatic keywords come from the bundled vocabulary when the page
  title, site, resource type or safe path provides evidence. They stay in memory and never become tags.
- **Search by meaning.** Searching `"creative arts"` also finds lettering
  resources. Searching `Brushwork` finds Lettering and its subtopics without
  adding unrelated Design pages. Quotation marks require a whole phrase within
  one field or label. The address bar uses the same local search after `fb` + **Tab**.

![Preview of New folder moving under Design and becoming Lettering](docs/organize-review.png)

<details>
<summary>See the context of a bookmark and the results of an alias search</summary>

![The bookmark context panel previews Lettering and Design](docs/organize-link.png)

![Searching for creative arts matches the broader subject across folders](docs/organize-search.png)

</details>

You can define up to 128 topics. Each can have one parent and up to
12 aliases. Names and aliases must be unique and can have up to
40 characters. A bookmark can have up to 12 explicit tags. When renaming
a topic, keep its old name as an alias to preserve existing matches.
Deleting a topic promotes its children one level. Tags, folder keywords,
notes and Chrome bookmarks remain intact.

### Review folder suggestions

Suppose **New folder** holds three React pages and you already have a
**Development** folder. Foldsby can suggest the name **React**, move the
folder under **Development** and add keywords such as `hooks` and `Front End`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/folder-suggestions-dark.png">
  <img src="docs/folder-suggestions.png" alt="Three matching pages support renaming New folder to React, moving it under Development and adding search terms">
</picture>

1. Open **Review folder names** or **Settings → Review suggestions**. Check the match count and
   expand **Affected folder paths** to see where nested folders will end up.
2. Select the changes you want. You can accept keywords while keeping a
   folder’s name and location. Choose **Edit first** to adjust the proposal.
3. Choose **Apply selected**. Review the result and choose **Undo** or
   **Keep changes** before closing the confirmation.

### How the offline engine works

**When you save a page**, Foldsby checks the folder choices it has learned
on this device. It then looks for a clear majority among distinct pages
from the same site or on the same topic. If those signals are sparse, it
can compare the new page with folder names and contents using BM25, a
text ranking method that accounts for folder size. It stays quiet when
the best match is already the current folder.
[See the save ranking rules](docs/suggestion-ranking.md).

**When you organize existing folders**, Foldsby scans the whole library,
even during a filtered search.
It compares saved titles, site names, folder paths and your search keywords.
For one-bookmark folders, the engine also looks for topic clues in safe URL
path words. It ignores query strings, fragments and sensitive routes when
extracting those clues. Tracking copies of a page cannot establish a
pattern by themselves.

Foldsby checks for a clear existing destination before proposing a new
group. If a page has no clear home, the engine compares its subject with
a built-in vocabulary and patterns in nearby folders. A topic can be useful
for search even when there is too little evidence to move a folder.

**When you generate topics**, Foldsby checks your saved web bookmarks
against a [bundled vocabulary](src/bookmarks-local/topic-vocabulary.ts).
A folder name can supply a new term when the full phrase occurs in titles
on at least two independent hosts. The [topic generator](src/bookmarks-local/auto-topics.ts)
leaves out notes, captured page metadata and folder search keywords.
A broader subject can find its descendants. A match on one child never
automatically adds its siblings.

**When you review Chrome folders**, a temporary knowledge graph connects
folders to pages, sites and topics. Foldsby [ranks the proposed groups](src/bookmarks-local/folders/collection-graph.ts)
in three steps.

1. Prefer groups that move fewer folders between the bookmarks bar and Other bookmarks.
2. Compare shared topics and terms using cosine similarity. A term shared by
   only two groups carries more weight than one shared by ten.
3. Break remaining ties in favor of groups supported by more distinct sites.

Only proposals that pass the [safety checks](docs/architecture.md#native-folder-collections)
enter this ranking. The graph orders them for review and is discarded
after analysis. The [local benchmark](#read-the-local-benchmark) separately
tests how well Foldsby can predict existing placements.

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

If a one-bookmark folder has a short uppercase brand name,
Foldsby can check it against the saved title and landing page address.
For example, if a folder called **ACME** holds a matching insurance
homepage, Foldsby can suggest **ACME Insurance** and terms such as `coverage`, `policies` and
`claims`. Both fields start unchecked. Choosing just the keywords helps
you find the page without renaming or moving the folder. Existing keywords
and learned destinations are protected.

### Review folder cleanup

Open **Settings → Review cleanup** with no pending edits. The review shows
current paths, bookmark counts and the reason for each suggestion.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/cleanup-dark.png">
  <img src="docs/cleanup.png" alt="Review cleanup proposes merging Docs into Documentation and leaves the proposal unchecked">
</picture>

| Group                 | What to look for                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Similar folders**   | Equivalent sibling names such as **Docs** and **Documentation**, overlapping saved pages, or related collections that could share a new home. |
| **One bookmark**      | A good existing destination for a lone page, or a new collection for related pages from different sites.                                      |
| **Chrome folders**    | A new parent folder for related one-bookmark folders, with the current and proposed paths of every member.                                    |
| **Suggested topics**  | A subject and its supporting clues. The same folder may also qualify for Chrome folders or Smart collections.                                 |
| **Smart collections** | Related folders you can find together by adding a shared search term. This tab appears only when a group qualifies.                           |
| **Empty folders**     | Only folders without bookmarks **and** without subfolders. Keep any you plan to use again.                                                    |

All cleanup tabs start unchecked. Changing the filter or switching tabs
clears the selection. Where available, **Select visible** checks only
the eligible rows currently shown.

- **Similar folders**, **One bookmark** and **Empty folders** let you
  expand a summary of affected paths, bookmarks and removals. Choose
  **Apply selected**. Removing folders requires a second confirmation.
- **Chrome folders** opens [a four-step review](#group-folders-in-chrome).
  The first three steps leave your bookmarks untouched until you choose **Move selected**.
- **Suggested topics** and **Smart collections** open a separate keyword
  preview. You can edit the terms before saving them locally.

After a Chrome cleanup batch, return to **Review cleanup** in the same
browser session to **Undo** or **Keep changes**. If a reviewed item has
since moved, Foldsby can refuse Undo to preserve the newer location.
A combined merge and grouping restores the original sibling order. If a
reviewed folder gained a page or its contents changed, Foldsby checks for
the newer work before moving it back. Reopen the review to see current data.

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
sites support the connection. For example, a page about HTTP headers
and a JSON formatter can share **APIs & HTTP**. A confirmed topic can
also join a collection already proposed for its siblings. Existing folders
with the same name take priority over creating another collection.

The following pairs illustrate the built-in rules.

| Example subjects                    | Suggested collection             |
| ----------------------------------- | -------------------------------- |
| Software design and web security    | **Software engineering**         |
| Productivity and time off           | **Time management**              |
| Email marketing and web analytics   | **Marketing & analytics**        |
| Video playback and entertainment    | **Video & entertainment**        |
| Hosted apps and staging sites       | **Web deployments**              |
| JavaScript and web development      | **Web development**              |
| Technical Q&A and web metadata      | **Developer reference**          |
| APIs, HTTP and JSON tools           | **APIs & HTTP**                  |
| Data science and data visualization | **Data science & visualization** |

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
checkbox to select an eligible topic, then choose **Review changes**. A
photography suggestion can include the search term `photos`. Choose
**Back to editing** to adjust the wording or **Apply changes** to save
those terms on this device. **Undo** is available in the confirmation
dialog. These keyword changes leave Chrome’s folder names and bookmark
locations intact.

A protected folder, an existing keyword on its path or a hosting hint
alone can keep an idea read-only. The keyword review always starts empty.
Return to **Review cleanup** after saving keywords to see the recalculated
suggestions. For filing, a comma-separated phrase such as
`application programming interface` requires all its meaningful words.
Search still accepts individual words.

#### Group folders in Chrome

Open **Settings → Review cleanup → Chrome folders** to see which
one-bookmark folders could share a new parent. Foldsby looks for related
topics from at least two independent sites in the same Chrome sync scope.
For example, a photography guide and a diagramming tool saved on different
sites could bring these two folders together under **Visual arts**.

| Before                            | After approval                        |
| --------------------------------- | ------------------------------------- |
| Other bookmarks / Hobbies / Links | Other bookmarks / Visual arts / Links |
| Other bookmarks / Tools / Saved   | Other bookmarks / Visual arts / Saved |

In this example, **Hobbies** and **Tools** both keep other bookmarks.
Both original folders keep their names and bookmarks. This action creates
one parent and moves two folders. It adds no keywords and deletes nothing.

1. **Analysis** shows bookmarks, folders, empty folders, one-bookmark
   folders and elapsed time. Check the local benchmark, then choose **Next**.
2. **Choose groups** shows the supporting topics, sites and every proposed
   path. Use **Show more** on large groups to reveal all members before
   selecting them. Choose **Review changes** to preview only what you checked.
3. **Review** compares the folder count before and after, identifies each
   move and flags crossings between the bookmarks bar and Other bookmarks.
   **Back** keeps your choices. **Cancel** clears them. Only **Move selected**
   writes to Chrome. Chrome may sync approved edits to your other devices.
4. **Done** shows the completed batch. Choose **Undo** to restore the
   previous paths and order, or **Keep changes** to finish. Search for
   `collection:Visual arts` to find bookmarks under the new parent.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/folder-review-dark.png">
  <img src="docs/folder-review.png" alt="Review of two folder moves into Visual arts, with before and after paths and the approval button">
</picture>

**Where the new folder goes.** Within one bookmark tree, Foldsby places
the group under the nearest shared parent. If a group spans the bookmarks
bar and Other bookmarks, it chooses the side that already holds more
members. A tie goes to Other bookmarks.

**When a group is skipped.** Foldsby checks the proposed moves together
so that choosing several groups cannot empty a populated user folder.
It also checks for name conflicts, protected paths and sync boundaries.
If nothing qualifies, the analysis remains available with no move action.
Changes to the library invalidate the old selection and trigger a fresh review.

#### Read the local benchmark

**Can Foldsby predict which folder you chose for a page?** The benchmark
hides the newest eligible bookmark in each participating folder and learns
from up to 32 older examples per folder. Both methods predict the same
hidden pages.
Foldsby checks each prediction against the original folder. Folder names,
notes and tags are excluded from the prediction features.

| Method               | How it predicts a folder                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Site and topic graph | Compares sites, recurring hostname terms, topics and filtered title and path words with each folder’s profile. |
| Site alone           | Picks the folder with the most examples from the same hostname.                                                |

The [prediction graph](src/bookmarks-local/folders/prediction-graph.ts)
gives distinctive clues more weight. For example, two sites such as
`blog.atlas.test` and `blog.orchid.test` can establish a recurring
hostname term that helps place `blog.north.test`. A single occurrence
cannot establish that pattern.

The graph also checks three kinds of semantic evidence.

| Signal           | Example                                                                                            | Safeguard                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Resource type    | A folder of webinars and screencasts can match a video on a new subject.                           | The format must recur across sites. To nominate a folder on its own, it must appear on every training page in that folder. |
| Specialist topic | A programming reference folder can match a related title and a recurring URL path.                 | All examples must share the topic. Words copied from a title into the URL cannot count as independent evidence.            |
| Related subjects | A folder containing PostgreSQL and MySQL can match SQLite through their shared Databases category. | At least two distinct subjects must support the category, and there must be no direct match, even a tie.                   |

These signals are evaluated in the benchmark. They never approve a move.
The graph uses the strongest applicable semantic match for each folder,
so overlapping clues do not accumulate extra votes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/folder-analysis-dark.png">
  <img src="docs/folder-analysis.png" alt="Local folder analysis comparing predictions for the same held-out bookmarks in a sample library">
</picture>

In a separate [reproducible synthetic example](src/bookmarks-local/folders/collection-analysis.test.ts)
several subjects share one site. The graph recovered **7 of 8** placements
(87.5%) and site matching recovered **3 of 8** (37.5%). Actual scores depend on how you
file pages. The result measures prediction of existing placements. It
cannot tell you whether you’ll like a proposed group or predict the
accuracy of the save card.

The benchmark needs at least two eligible folders in one sync scope with
three distinct eligible pages directly in each. Ties and missing evidence
count as misses. The review shows an explanation when there is too little
data. Analysis time includes the local comparison and excludes loading the
tree, rendering and applying changes.
[See the evaluation rules](docs/architecture.md#local-prediction-benchmark).

#### Find related folders across the library

To keep the existing paths, open **Settings → Review cleanup → Smart
collections**. In the example above, you can add `Visual arts` to both
folders as a shared search term. This review has its own selection.
Foldsby skips protected folders and paths with existing keywords.
A folder can belong to at most one proposed smart collection.

1. Filter by topic or path to locate a collection. Review all its members,
   using **Show more** for large groups. Each group starts unchecked.
2. Select the collection and choose **Review changes**. Each folder keeps
   its own topic terms alongside the proposed shared phrase. You can edit
   the draft before saving or use **Undo** right after approval.
3. Search for `Visual arts` for ordinary results or `collection:Visual arts`
   to match a whole folder name or a complete folder keyword, including inherited keywords.
   Use the exact query shown on each card to avoid unrelated title matches.

These collections use local search context. Chrome folder names and
locations stay intact. You can remove a folder from a collection by
editing its search context. Adding the phrase to another folder includes
its bookmarks in the same search. The collection does not need a separate
index, external service or access to any bookmarked page.

### Edit folders yourself

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/settings-dark.png">
  <img src="docs/settings.png" alt="Folder settings showing the name, parent and search context for Engineering">
</picture>

Open **Settings → Folders & search**. Select any editable folder, change its
name or parent, or add up to 300 characters of keywords. Try adding
`weekend routes` to **Travel**. Review and apply the change, then
[search for those words](store/screenshots/03-search.png). The results include
bookmarks in **Travel / Italy**, even if their titles never use those words.
Keywords follow the folder when you move it. Clear the field and save to remove them.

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

<picture>
  <img src="docs/library-search.png" alt="Search results for system design with matching title and folder terms highlighted">
</picture>

- **Search by what you remember.** Search titles, notes, tags, sites, folders
  and URLs. Try `javascript` to find “ES6 handbook”, a one-character typo on a
  longer word, or add `last week` to favor recent saves. Select a folder to
  include its subfolders. Sort by relevance, date, title or domain, and filter
  by tag, untagged pages, or saves older than six months.
- **Search an exact collection.** Type `collection:Visual arts` to match a
  complete folder name anywhere in the path or a whole saved keyword.
  This includes bookmarks in subfolders. A matching page title alone
  will not appear in these results.
- **Follow a topic.** Open **Related bookmarks** to find pages with distinctive
  words in common. **Suggested searches** highlights recurring topics and
  sites in recent saves.
- **Add context.** Write a searchable note about why a page mattered. Use
  **With notes** to find it later.
- **Review duplicates.** Compare copies of the same
  page, including links with different tracking parameters. Foldsby checks
  the retained copy again before deletion. You can undo the latest deletion
  or batch within the browser session.

<details>
<summary>See the duplicate review before deletion</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/duplicates-dark.png">
  <img src="docs/duplicates.png" alt="Foldsby compares copies in Inbox and Travel, with one selected for removal">
</picture>

</details>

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

Foldsby asks for your agreement before loading the bookmark tree. It ranks
matches in your browser without fetching saved pages or sending bookmark
data to a server. It needs no account, API key or model download. The
analysis graph and benchmark scores stay in memory. Foldsby encrypts saved
notes, tags, personal topics, page descriptions, folder keywords and filing preferences in
this browser profile.

With optional site access, Foldsby checks that the active tab matches the
new bookmark before showing the suggestion card. If you also enable page
description capture, it reads the page’s declared description and keywords.
Choose **Settings → Preferences → Revoke site access** to stop both features.

Opening a link visits its destination. Chrome can independently sync
bookmarks and edits across devices. For a device-only library, turn off
bookmark sync in Chrome.

### Back up private data

Open **Backups** in the library sidebar. **Export backup** saves notes, tags, topics, page descriptions, folder keywords and
filing preferences as **unencrypted JSON**. Store the file securely. Use
Chrome’s own bookmark export to save your bookmark tree separately.

**Import backup** checks the file and its destinations before asking to
replace private data. Foldsby checks again when you confirm. If several
bookmarks or folders could match, resolve those duplicates first. Keep
a recent backup until you have checked the restored library. Older backups
without a topic catalog preserve your current topics. Backups containing topics
require a build that supports them, including when the catalog is empty.

Read the [privacy policy](docs/privacy.md) for details on storage, Undo
records and deletion. The [permission guide](store/permissions.md) explains
why Foldsby requests each Chrome permission.

## Development

```sh
pnpm check
pnpm exec playwright install chromium
pnpm e2e
```

To reproduce the example with synthetic data, run
`pnpm exec vitest run src/bookmarks-local/folders/collection-analysis.test.ts`.

For a timing benchmark, run the following after installing Chromium. It
creates 1,000 synthetic bookmarks in 100 folders in a disposable profile,
reports five analysis times and their median, then checks that the tree and
local settings are unchanged. Compare results on the same machine.

```sh
pnpm build
pnpm exec playwright test e2e/cleanup.spec.ts --grep "benchmark analysis"
```

The [typography test](e2e/typography.spec.ts) checks that both Geist
subsets load from the extension offline, that the layout fits a narrow
panel and that theme changes reach an open popup. The [save tests](e2e/save.spec.ts)
also check that closing the page card removes its temporary fonts.

The [dependency tests](tests/boundaries.test.ts) check the production import
graph for cycles and keep view and storage code out of the ranking and
planning modules.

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
Run `pnpm e2e:native` with the cached Docker image to test Chrome's real
address bar and context menu. The runner uses a disposable display with no
network access. It checks an editable miss, retained keyboard focus, consecutive
address-bar searches without a mouse click, pausing on the review row,
selected-text searches and the URL opened by **Enter**. It compares the native bookmark tree before and after.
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
matches the copy in the kit. See the [store guide](store/) for the publisher checklist.
