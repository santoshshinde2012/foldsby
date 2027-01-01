# Changelog

## [Unreleased]

### 1.4.0 release candidate

[Watch the walkthrough](docs/user-guide.md#watch-the-walkthrough) ·
[View the screenshots](store/screenshots/) ·
[Read the privacy policy](docs/privacy.md)

The toolbar shortcuts reuse the existing Chrome menu permission. Required
permissions and optional site access are unchanged from 1.3.0.

- Right-click the Foldsby toolbar icon to review folder names or group
  folders. Both commands open a preview and keep the current search.
- Open a populated section in Group folders when Chrome folders has no
  proposals. Show search tips in the compact side panel.
- Group technical articles, community profiles, developer tools and exports
  using local titles and addresses. Existing topic groups take priority.
- Suggest broader names for mixed collections and group related subfolders.
  The new Mixed folders review lists each bookmark before moving it into
  a new child folder. Selections start empty and support Undo.
- Suggest names for existing folders and shared subjects for nested collections
  using local bookmark evidence. These additional names start unchecked.
- Preview folder renames, moves and keyword updates separately before applying.
  The preview includes every affected subfolder and identifies keyword-only changes.

## [1.3.0]

[Foldsby 1.3.0](https://chromewebstore.google.com/detail/foldsby-%C2%B7-smart-bookmarks/admlmeijmfpacbgdilicekeaeiaebool)
launched on the Chrome Web Store on December 31, 2026. This release includes
listings in 16 languages, [screenshots](https://github.com/santoshshinde2012/foldsby/tree/8ae35ebcfd4d666ed52bbb39acd57bc808b59a03/store/screenshots), a
[captioned walkthrough](https://youtu.be/I6vfYjrCNis) and an
[updated privacy policy](https://github.com/santoshshinde2012/foldsby/blob/8ae35ebcfd4d666ed52bbb39acd57bc808b59a03/docs/privacy.md).

### Added

- The library keeps the search field in place, highlights matches in titles and folder paths, and puts secondary filters and backup actions behind separate controls.
- Folder branches can collapse. In larger libraries, search by path to find a folder inside a closed branch.
- A redesigned welcome screen, settings editor, save popup and compact side panel accompany the new folder review layout.
- Review all matches beside the current page from the address bar. Use `? system design` in Foldsby mode to go directly to the panel. A missed search stays editable.
- Search from Chrome’s address bar with `fb` and **Tab**. See highlighted matches with folders and sites, with one result per saved URL.
- Select text on a page and choose **Search bookmarks with Foldsby** to see matches in Chrome’s side panel. This adds the `contextMenus` permission and needs no site access.
- Review System Design and Design Patterns as separate topics under Software design. Search by alias, including system architecture and the singular design pattern.
- Focus on search while typing in All bookmarks. Open the organization tools without clearing the query and return to the full toolbar by clearing it.
- Find supported Chrome tools, IPv4 application links and shop homepages through additional offline search terms. These hints leave Chrome bookmarks and personal tags untouched.
- Preview suggested topic hierarchies and aliases from existing bookmarks. Inspect matching titles by topic before saving selected additions.
- Find more bookmarks using local search hints for page roles, development environments and resource types. Filter filename extensions, sensitive paths and generic subdomains out of topic evidence.
- Open folder name and grouping previews directly from the library or side panel. Personal topic suggestions require opt-in and show their supporting page counts.
- Define topics, aliases and parent topics offline. Attach labels to a folder or a bookmark, inspect the link’s context and find it by a broader subject or quoted phrase.
- Assign temporary search keywords to bookmarks with clear title or site evidence. Notes and URL paths can inform personal topic search while remaining excluded from suggested names.
- Encrypt personal topics with the other private collections. New JSON exports include them. Importing a legacy file preserves existing topics.

### Fixed

- You can pause on the address-bar review row before pressing Enter. Foldsby keeps only the window number after the usual 750 ms grace period, for up to 15 seconds after cancellation.
- The Linux side panel shows **F6** then **Ctrl+L** for keyboard-only searches. If Chrome consumes **Ctrl+L** but leaves the search field focused, typing no longer changes the previous query. Press **Esc** to edit it again.
- The save popup keeps unsaved text tied to the current bookmark, and switching settings tabs retains the folder draft and filter.
- The default order reads “Newest” while browsing and “Relevance” while searching. The compact library menu closes on selection and keeps keyboard focus inside while open.
- Restore sibling order when undoing combined cleanup actions. Check for changed descendants before moving reviewed folders. Reject incomplete groups before creating folders.
- Keep native searches tied to the selected bookmark, even if another tab edits or removes it. Preserve whole Unicode characters when clipping selected text.
- Prefer exact titles and sites, recognize dotted names like Node.js, and keep pasted web addresses scoped to the matching site and path.
- Clear all filters from the empty state and respect keyboard focus on links, action buttons and editors.
- Refresh single-bookmark Undo only when its own recovery record changes. Folder cleanup receipts no longer trigger competing recovery reads.
- Recheck personal tags and topics before writing a reviewed folder change. If another tab changes the evidence, Foldsby stops and rolls back earlier edits in that batch.
- Count each distinct page once per personal topic, including when different topic names have similar Unicode spellings.

## [1.2.0]

### Improved

- The library, side panel, save popup, settings and in-page suggestion card share locally bundled Geist typography, clearer keyboard focus and an indigo theme. Narrow panels keep the folder and sort selectors together, leaving more room for results.
- The offline prediction benchmark recognizes resource types across sites, specialist folders with recurring title and path terms, and related topics such as different databases.
- The local benchmark learns recurring hostname terms and gives more weight to clues shared by fewer folders. Chrome folder review also measures how distinctive a topic is across proposed groups when ordering them.
- **Analysis → Choose groups → Review → Done** guides Chrome folder changes. Compare before-and-after totals, inspect the paths in light or dark mode, and go back without losing your choices.
- A temporary graph ranks eligible groups by moves between roots, topic similarity and site coverage. A separate local benchmark compares predictions from site and topic features with a site-only baseline and shows the sample size.
- **Chrome folders** in Review cleanup can place related one-bookmark folders from different branches under a shared parent. It previews each path, flags moves between the bookmarks bar and Other bookmarks, and supports Undo.
- **Smart collections** and **Suggested topics** offer editable local search keywords while keeping folders in place. Exact searches such as `collection:Visual arts` match native folder names and complete keywords.
- Offline cleanup recognizes more combinations of related subjects, including APIs and HTTP, web development and developer reference materials. It checks learned names and protected ancestors before creating a parent.
- Filing checks complete keyword phrases to reduce unrelated suggestions.
- Folder suggestions can expand an abbreviated brand and add matching search terms based on a confirmed landing page. Both suggestions start unchecked.
- Cleanup recognizes more one-bookmark folders using local title clues and known websites. Matching homepages can share a Site shortcuts collection. Less certain labels remain read-only topic ideas.
- Review filing keeps a bookmark in each populated user folder, even across filters. Folder organization and empty-folder cleanup also protect the last child of a folder.
- Manual moves show which folders would lose their last bookmark. Bulk moves require confirmation for those paths and check the selection again before moving anything.

## [1.1.1]

### Fixed

- The library shortcut now defaults to Alt+Shift+F (Option+Shift+F on macOS). Chrome could leave the previous shortcut unassigned.
- Address-bar searches discard outdated results when bookmarks, consent or private data change.
- Folder cleanup starts with no selections. The summary lists the affected paths and counts. A filter change clears approval, and removing folders requires a second confirmation.
- Undo checks for newer Chrome edits and restores same-name folders. Duplicate deletion verifies the retained copy and saves recovery information before removing anything.
- A failed local read no longer looks like an empty collection. Backup import checks the file and destinations before confirmation and again before a restore. Export clearly identifies plain-text JSON.
- New saves in account-backed folders can trigger suggestions. Optional metadata capture verifies the visible page, permission and saved bookmark again before writing.
- Offline suggestions distinguish paths on unrelated sites and abstain on ambiguous matches. Bulk filing uses evidence from the whole library. Repeated page descriptions have less influence on search order.

### Improved

- Search precomputes typo neighbours once per query, library loading joins tags and metadata in linear time, and backup import remaps notes by URL after a reinstall.
- Cleanup Undo recreates parent folders first, survives closing Settings in the same session, and the library adds compact side-panel layout, bulk triage, sort and revisit filters.
- Folder suggestions treat ambiguous words as incomplete evidence, recognize custom-named folders from their contents, and keep mixed-script libraries intact. Search reranks matched bookmarks with library-wide term statistics.

## [1.1.0]

### Added

- The toolbar reuses one library tab. The side panel, `fb` address-bar search and keyboard shortcuts open the same local library.
- Duplicate deletion can be undone in the current session. Private notes, tags, folder keywords, filing rules and optional page descriptions can be exported and imported as a local JSON backup.
- Search caches tokenized bookmarks, tolerates a one-character typo on longer terms, and can match tags and opted-in page descriptions.
- Settings cleanup suggestions can be applied and undone after confirmation.

### Improved

- Notes, tags and page descriptions use encrypted IndexedDB storage with migration from earlier local collections. Large libraries are no longer capped at 200 notes or 2,000 filing scans.
- HTTP and HTTPS site access is optional and requested only for in-page cards or page-description capture.

## [1.0.12]

### Added

- **Settings → Review cleanup → Suggested topics** offers a subject for one-bookmark folders that still have no proposed move. You can see the clues behind each topic and filter the list. Uncertain pages stay visible under **Needs more evidence**.
- Offline matching uses a bundled vocabulary, related words and repeated patterns in sibling folders. It needs no downloads or new permissions. Topic review leaves bookmarks and search keywords untouched.

## [1.0.11]

### Improved

- **Settings → Review cleanup → One bookmark** now uses saved titles, public hostnames, safe URL path words and existing folder context to find destinations on this device. The review shows which clues supported each suggestion and how many folders stayed separate.
- The engine can group related subjects under a shared parent when there is no more specific collection. Ambiguous matches, project identifiers and sensitive URL fields are excluded from this pass.

## [1.0.10]

### Added

- Settings → Review cleanup offers an offline preview of similar folders, truly empty folders and one-bookmark folders. It explains possible destinations and keeps this review separate from folder edits.
- Related site folders can suggest a new shared collection when the sites and labels agree. Individual bookmarks from different sites can also share a specific topic in their saved titles.

## [1.0.9]

### Improved

- Folder suggestions recognize common product names, technology stacks and versions using local evidence. They can group related folders under a shared subject or an existing reference folder.
- Search suggestions include useful synonyms. Generic parent folders no longer inherit a proposed name or keywords from a handful of direct links.
- The review marks folders with subfolders. Skipping a move also skips any shortening that would lose the subject outside the new parent.

## [1.0.8]

### Added

- Settings analyzes the current library locally and suggests folder names, moves into existing folders and search keywords.
- Review the supporting page counts and affected paths, fine-tune individual fields and apply the selection in one click. Undo is available while the confirmation stays open.
- A fresh bookmark check prevents applying a proposal after a page changes, even when the number of bookmarks stays the same.

## [1.0.7]

### Added

- Settings lets you rename or move folders, preview naming changes across a filtered set and undo the batch while the confirmation stays open.
- Search includes local folder keywords and passes them down to subfolders.
- A welcome screen asks for agreement before Foldsby reads the bookmark library. Settings → Preferences controls save suggestions and page cards.
- Notes, filing rules and folder keywords use local authenticated encryption. Existing notes and rules migrate on their first successful read.
- The Web Store materials include screenshots, promotional graphics, localized descriptions, reviewer instructions and a privacy policy.

## [1.0.6]

### Added

- Foldsby suggests a folder when you save a new bookmark in Chrome. The
  in-page card explains the match and lets you move the bookmark, choose a
  different folder, keep the original location or dismiss the suggestion.
- Filing preferences stay on the device. Undo restores a moved bookmark and
  reverses the preference learned from the move.
- The library adds search, related bookmarks, notes, duplicate review and
  filing suggestions for existing bookmarks.
- The extension includes 16 languages and follows the system theme by default.
