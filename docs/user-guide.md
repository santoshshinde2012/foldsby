# Foldsby user guide

[Install](../README.md#install) · [Organize folders](folders.md) · [Search](#search-directly-in-chrome) · [Topics](#search-by-topic) · [Save a page](#save-another-page) · [Backups](#back-up-private-data) · [Video](#watch-the-walkthrough)

Open Foldsby from Chrome’s toolbar. Choose **Agree and open library** to let
Foldsby read your bookmarks. If you chose **Not now**, the toolbar icon
brings you back to setup. No import is necessary.

**Toolbar shortcuts in the [1.4.0 source build](development.md#install-from-source).**
After setup, pin Foldsby from Chrome’s Extensions menu. Right-click its icon
to choose **Review folder names** or **Group folders** from any tab. The
shortcut opens the library and keeps an existing review or editor intact.
Close that dialog first to start a different review. Neither shortcut
changes a bookmark or requires site access.

**Start with a preview.** In **All bookmarks**, select **Review folder names**
to rename existing folders or **Group folders** to compare new parents.
Check the **Folder name** boxes, choose **Review changes** and verify the
**Folder renames** count before choosing **Apply selected**. A keyword-only
selection changes local search. You can close the preview without changing Chrome.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="organize-dark.png">
    <img src="organize-home.png" alt="Foldsby library with folder reviews, My topics, and searchable keywords on individual bookmarks">
  </picture>
</p>

The examples in this guide use sample bookmarks. Your suggestions will depend on what you’ve saved.

## Keyboard shortcuts

| Action                    | Windows and Linux | macOS          |
| ------------------------- | ----------------- | -------------- |
| Focus the address bar     | Ctrl+L            | ⌘L             |
| Save a bookmark in Chrome | Ctrl+D            | ⌘D             |
| Open the Foldsby library  | Alt+Shift+F       | Option+Shift+F |
| Open the side panel       | Ctrl+Shift+Y      | ⌘+Shift+Y      |

If a shortcut is already in use or remains unassigned after an update,
choose a free combination in `chrome://extensions/shortcuts`.

## Find your way around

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

Open **Filters** to show tags and date options. Choose the keyboard icon beside
search for **Search tips**. Version 1.4.0 also shows this button in the
side panel, so you can check the address bar shortcut without clearing a search.

## Search directly in Chrome

**[Download the Chrome search demo (MP4, 31 seconds)](https://github.com/santoshshinde2012/foldsby/raw/main/docs/foldsby-native-search.mp4)** · [Read the captions](foldsby-native-search.srt)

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

<details>
<summary>See the address bar and side panel in Chrome for Testing</summary>

These captures use five sample bookmarks and a local reading page with networking disabled.

![The Chrome address bar shows two System Design bookmarks with their saved folders and sites](native-address-bar.png)

![Selecting Decorator Design Pattern leaves the article visible alongside matching bookmarks](native-selection.png)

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

Foldsby uses the `contextMenus` permission for
[selected-text search](../src/bookmarks-local/selection-search.ts). Only choosing
the command passes your selection to Foldsby. It uses up to 200 characters
without writing the query to storage or adding it to a URL. No site access
is needed. This search leaves the page and your bookmarks unchanged.

### Start another search on Linux

1. Press **F6** to move focus out of the panel, then **Ctrl+L** to select the address bar.
2. Type `fb`, press **Tab** and wait for **Foldsby** to appear.
3. Type `system design`. Choose **Review results in the side panel** to compare
   the matches or press **Enter** to open the first saved page.

Some Linux builds of Chrome select the address bar on **Ctrl+L** while the
panel still receives typing. If this happens, Foldsby protects your existing
query and highlights the shortcut. Use **F6**, then **Ctrl+L** to continue in
Chrome, or **Esc** to edit the original search. Chrome controls keyboard focus.

![A System Design search in Chrome’s side panel with the F6 and Ctrl+L keyboard hint](native-panel-keys.png)

## Rediscover your bookmarks

<p align="center">
  <picture>
    <img src="library-search.png" alt="Search results for system design with matching title and folder terms highlighted">
  </picture>
</p>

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

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="duplicates-dark.png">
    <img src="duplicates.png" alt="Foldsby compares copies in Inbox and Travel, with one selected for removal">
  </picture>
</p>

</details>

## Search by topic

A topic can have several names, called aliases, and one broader topic.
A bookmark about Redux, for example, can match a search for React.
Your topic map, or ontology, lives in Foldsby. One bookmark can match several topics
while staying in a single Chrome folder.

### Discover topics from your bookmarks

Open **My topics → Suggest topics**. For example, selecting **Redux** can
include this entire path. Searching for `ReactJS`, an alias of **React**,
then finds the Redux guide.

**Software engineering → Web development → Frontend → React → Redux**

**System Design** and **Design Patterns** are separate topics under
**Software design**. `System architecture` is an alias for the first,
and `Design pattern` for the second. A broader search for `software design`
can find both. Existing personal aliases keep their meaning. If you already
assigned one of those names to a different topic, edit it in **My topics**
before requesting new suggestions.

![The Suggested topics preview includes Redux and its parents, matching page counts and aliases](organize-auto-topics.png)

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
The [local benchmark](offline-engine.md#read-the-local-benchmark) tests folder predictions separately.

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

![Bookmark context shows the inferred Web interface keyword for Orchard - Front End and an empty Tags field](organize-context.png)

A broad hint like `Local files` or `Private network` describes a resource.
Use a note or tag to record why you saved it. Inferred keywords stay in memory.
They never become personal tags, change titles or influence folder moves.

### Define your own topics

Suppose your library has a **Design** folder and a **New folder** with
three pages about lettering. In **My topics**, create **Design** with
the alias `Creative arts`. Create **Lettering** with the aliases
`Calligraphy, Brushwork` and select **Design** as its broader topic.

![My topics shows the Lettering aliases and Design as the broader topic](organize-topics.png)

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

![Preview of New folder moving under Design and becoming Lettering](organize-review.png)

<details>
<summary>See the context of a bookmark and the results of an alias search</summary>

![The bookmark context panel previews Lettering and Design](organize-link.png)

![Searching for creative arts matches the broader subject across folders](organize-search.png)

</details>

You can define up to 128 topics. Each can have one parent and up to
12 aliases. Names and aliases must be unique and can have up to
40 characters. A bookmark can have up to 12 explicit tags. When renaming
a topic, keep its old name as an alias to preserve existing matches.
Deleting a topic promotes its children one level. Tags, folder keywords,
notes and Chrome bookmarks remain intact.

## Save another page

Press <kbd>Ctrl</kbd> + <kbd>D</kbd> or <kbd>⌘</kbd> + <kbd>D</kbd> as usual.
Foldsby checks where you’ve saved similar pages. When one folder stands out,
it suggests that folder and explains why. **You decide whether to move the bookmark.**

![Chrome’s bookmark editor keeps focus while Foldsby suggests moving Decorator Design Pattern from Inbox to Design Patterns](native-save.png)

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

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="preferences-dark.png">
    <img src="preferences.png" alt="Preferences for folder suggestions, in-page cards, learning from choices and optional page descriptions">
  </picture>
</p>

</details>

## Appearance

Choose **Light**, **Dark** or **Auto** in the library. The side panel
and save popup follow that choice. The in-page card follows your system
theme and leaves the site’s typography alone.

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
          <source media="(prefers-color-scheme: dark)" srcset="save-popup-dark.png">
          <img src="save-popup.png" alt="Foldsby suggests Design Patterns for the new Decorator bookmark, with a note and two tags ready to save">
        </picture>
      </td>
      <td>
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="side-panel-dark.png">
          <img src="side-panel.png" alt="Searching for design pattern in the side panel highlights matching words and folder names">
        </picture>
      </td>
    </tr>
  </tbody>
</table>

The library, settings, popup, side panel and in-page card share **Geist**
typography, indigo controls and visible keyboard focus. Both variable font
files (Latin and Latin Extended) ship [inside the extension](../src/ui/fonts/)
under the [SIL Open Font License](../src/ui/fonts/OFL.txt). Other scripts use
fonts already on your device. No font or icon downloads are needed.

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

## Back up private data

Open **Backups** in the library sidebar. **Export backup** saves notes, tags, topics, page descriptions, folder keywords and
filing preferences as **unencrypted JSON**. Store the file securely. Use
Chrome’s own bookmark export to save your bookmark tree separately.

**Import backup** checks the file and its destinations before asking to
replace private data. Foldsby checks again when you confirm. If several
bookmarks or folders could match, resolve those duplicates first. Keep
a recent backup until you have checked the restored library. Older backups
without a topic catalog preserve your current topics. Backups containing topics
require a build that supports them, including when the catalog is empty.

Read the [privacy policy](privacy.md) for details on storage, Undo
records and deletion. The [permission guide](../store/permissions.md) explains
why Foldsby requests each Chrome permission.

## Watch the walkthrough

**[Watch Foldsby 1.4.0 on YouTube (1:45)](https://www.youtube.com/watch?v=wdq4XzgEp0c)** · [Download MP4](https://github.com/santoshshinde2012/foldsby/raw/main/store/demo/foldsby-demo.mp4) · [English captions](../store/demo/foldsby-demo.srt)

Turn on English captions for step-by-step instructions. This silent recording
uses 16 sample bookmarks in a separate browser profile. The pages were loaded
before going offline. You can try the searches without changing any folders.

| Time                                                       | What to look for                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [00:00](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=0s)  | Start in Chrome’s Bookmark Manager with **New folder**, **Misc** and **Developer**.                                                                    |
| [00:13](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=13s) | [Review folder names](folders.md#review-folder-suggestions) suggests **System Design** and **Design Patterns**. Compare the paths and search keywords. |
| [00:32](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=32s) | [Split a mixed folder](folders.md#organize-mixed-folders). Review five moves, then check both new subfolders in Chrome.                                |
| [01:02](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=62s) | Type `fb`, press **Tab** and search for `system design`. The folder helps identify a saved guide to load balancing.                                    |
| [01:14](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=74s) | Search for `design patterns` and compare three matches in the side panel.                                                                              |
| [01:29](https://www.youtube.com/watch?v=wdq4XzgEp0c&t=89s) | In Foldsby mode, enter `? Santosh Shinde` to open results alongside the page you’re reading.                                                           |

Using the earlier release? [Watch the 1.3.0 walkthrough on YouTube (54 sec)](https://youtu.be/I6vfYjrCNis).

<details>
<summary>See the folder preview and the side panel</summary>

![Review new folder names, keywords and both proposed paths](../store/screenshots/02-folder-names.png)

![Five bookmarks in Developer are ready to move into two proposed subfolders](../store/screenshots/03-group-folders.png)

![The side panel shows three matches for selected text beside a sample article](../store/screenshots/05-side-panel.png)

</details>

[Foldsby](../README.md) · [Folder guide](folders.md) · [Offline engine](offline-engine.md) · [Privacy](privacy.md)
