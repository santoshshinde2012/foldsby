# Organize Chrome folders

[User guide](user-guide.md) · [Rename](#review-folder-suggestions) · [Group](#group-folders-in-chrome) · [Clean up](#review-folder-cleanup) · [Edit manually](#edit-folders-yourself)

In the [1.4.0 source build](development.md#install-from-source), right-click the
Foldsby toolbar icon to jump to **Review folder names** or **Group folders**.
You can also open both tools from the library. Opening a review
leaves your Chrome bookmarks untouched and never loads the saved pages.

| Where to start                   | What you can review                                         | What starts selected                                                                             |
| -------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Review folder names**          | Folder names, parent folders and search keywords            | New interpretations of existing names, personal topics and one-page suggestions start unchecked. |
| **Group folders**                | Similar folders, collections, topic ideas and empty folders | Nothing. Review each group before approval.                                                      |
| **Review filing** in the library | A better existing folder for an older bookmark              | You review each move individually.                                                               |

If you only want better search results, you can keep the current folder
names and paths. Select just the suggested keywords, or use
[smart collections](#find-related-folders-across-the-library) to find
related folders with one search.

## Review folder suggestions

A subject shown next to a folder explains the suggestion. Look for the
**Folder name** checkbox to see whether Foldsby proposes a Chrome rename.
A **Search only** row adds local keywords.

1. Open **Review folder names** in the library or **Settings → Review suggestions**.
   The scan covers the whole library, including bookmarks under nested folders.
2. Check the names you want or choose **Select all names** to include the
   available renames. This preserves your other selections. If a shortened
   name depends on a move, select the move first. **Edit first** lets you
   adjust names, parents and keywords manually.
3. Choose **Review changes**. Compare the before and after paths. A renamed
   parent changes every path underneath it, even if the child names stay the
   same. **Back to suggestions** preserves the checkboxes.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="folder-suggestions-dark.png">
    <img src="folder-suggestions.png" alt="Two suggested renames start unchecked. A notice explains that the three selected keyword updates leave Chrome folder names unchanged.">
  </picture>
</p>

In this example, three System Design articles support changing **Developer**
to **System Design**. The **React** and **Vue** subfolders both support
renaming **Learn** to **Front End**. Selecting both names gives two renames,
four affected paths and three keyword updates.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="folder-change-preview-dark.png">
    <img src="folder-change-preview.png" alt="Review changes shows two folder renames, zero moves, three keyword updates and four before and after paths.">
  </picture>
</p>

## Apply folder suggestions

1. Choose **Apply selected** to update the original Chrome folders in place.
   The number on this button counts all selected changes. Check **Folder
   renames** for the number of native names that will change. If a bookmark
   changed during review, reopen Settings to refresh the evidence.
2. Check the result. Choose **Undo** to restore the previous names, locations
   and keywords or **Keep changes** to finish. Undo is available until you
   close this confirmation. Chrome may sync approved edits to other devices.

## Organize mixed folders

A single folder can contain several subjects. Foldsby separates naming the
parent from grouping its contents. You can accept either change on its own.

**Group folders** opens **Chrome folders** when there are suggested parents.
If that list is empty, it prioritizes **Mixed folders** and then other
available suggestions. You can switch sections at any time. If no groups
qualify, **Chrome folders** still offers a local analysis.

1. In **Review folder names**, look for an unchecked name supported by
   several subjects. **Review changes** shows every affected path.
2. In **Group folders**, use **Similar folders** or **One bookmark** to
   compare proposed parents for existing folders. For example, **React**
   and **CSS** can sit together under **Frontend** and keep their names.
3. If several topics recur among pages saved directly in a folder,
   **Mixed folders** lists proposed children. Select the groups you want.
   For a long list, use **Show more** until every page has been revealed.
4. Choose **Review changes**. Check both paths and the exact page titles.
   **Back** preserves your selection. **Move selected** creates only the
   chosen folders and moves their listed bookmarks. Unmatched pages stay
   with their current parent. This action deletes no existing folders.
5. Choose **Undo** or **Keep changes** before starting another group.
   If the library changes during review, check the updated proposals again.

For example, a **Developer** folder may hold repositories, technical posts,
a public profile, a debugging tool and an exported image. After grouping
the strongest subjects, Foldsby checks the remaining pages for **Articles
& community** and **Developer tools & exports**. A profile can be personal
and an export can be temporary. Check those titles before you choose
either group. Leave a group unchecked to keep its pages in place.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="mixed-folders-dark.png">
    <img src="mixed-folders.png" width="896" alt="Choose groups shows two selected subfolders in Developer. Each lists its current path, proposed path and sample bookmarks before review.">
  </picture>
</p>

[How the engine groups mixed folders](offline-engine.md#how-mixed-folders-are-grouped) ·
[What happens after approval](diagrams/README.md#mixed-folders)

## Group folders in Chrome

Open **Settings → Review cleanup → Chrome folders** to see which
one-bookmark folders could share a new parent. Foldsby looks for related
topics from at least two independent sites in the same Chrome sync scope.
For example, a photography guide and a diagramming tool saved on different
sites could bring these two folders together under **Visual arts**.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/folders-narrow.svg">
    <img src="diagrams/folders.svg" alt="Before approval Links is under Design and Saved is under Photography. After approval the two folders share a new parent named Visual arts on the bookmarks bar.">
  </picture>
</p>

The solid folders move together under the new dotted parent. **Design**
and **Photography** both keep other bookmarks. **Links** and **Saved**
keep their names and contents. This action creates one parent, moves
two folders and leaves search keywords alone.

1. **Analysis** shows bookmarks, folders, empty folders, one-bookmark
   folders and elapsed time. Check the [local benchmark](offline-engine.md#read-the-local-benchmark), then choose **Next**.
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

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="folder-review-dark.png">
    <img src="folder-review.png" alt="Review of two folder moves into Visual arts, with before and after paths and the approval button">
  </picture>
</p>

**Where the new folder goes.** Within one bookmark tree, Foldsby places
the group under the nearest shared parent. If a group spans the bookmarks
bar and Other bookmarks, it chooses the side that already holds more
members. A tie goes to Other bookmarks.

**When a group is skipped.** Foldsby checks the proposed moves together
so that choosing several groups cannot empty a populated user folder.
It also checks for name conflicts, protected paths and sync boundaries.
If nothing qualifies, the analysis remains available with no move action.
Changes to the library invalidate the old selection and trigger a fresh review.

## Find related folders across the library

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

## Review folder cleanup

Open **Settings → Review cleanup** with no pending edits. The review shows
current paths, bookmark counts and the reason for each suggestion.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="cleanup-dark.png">
    <img src="cleanup.png" alt="Review cleanup proposes merging Docs into Documentation and leaves the proposal unchecked">
  </picture>
</p>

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
- **Chrome folders** opens [the four-step review above](#group-folders-in-chrome).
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

### Review a topic without moving a bookmark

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

### How one-bookmark suggestions work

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

## Edit folders yourself

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="settings-dark.png">
    <img src="settings.png" alt="Folder settings showing the name, parent and search context for Engineering">
  </picture>
</p>

Open **Settings → Folders & search**. Select any editable folder, change its
name or parent, or add up to 300 characters of keywords. Try adding
`weekend routes` to **Travel**. Review and apply the change, then
search for `weekend routes`. The results include
bookmarks in **Travel / Italy**, even if their titles never use those words.
Keywords follow the folder when you move it. Clear the field and save to remove them.

**Bulk rename** applies to all matching folders, including matches beyond
the first screen. Filter first to narrow the selection. Clean up spacing,
capitalize words or switch to lowercase. Capitalizing also turns underscores
into spaces. The preview shows changes to nested paths before you approve.

Chrome can sync approved names and moves. Search keywords stay local.
Built-in and managed folders are protected. Foldsby checks for cycles, new
sibling name conflicts and outdated previews. You can undo the batch while
the confirmation remains open. If another edit intervenes, Foldsby may
decline to undo it. Only **Review cleanup** offers folder removals and merges.

## Keep folders populated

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

[Foldsby](../README.md) · [User guide](user-guide.md) · [How suggestions work](offline-engine.md) · [Undo and recovery](architecture.md#cleanup-and-recovery)
