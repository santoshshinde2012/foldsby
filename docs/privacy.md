# Foldsby privacy policy

**Updated December 30, 2026** · Foldsby for Chrome

Personal topics and search from selected text are features of the development
build after 1.2.0. The original 1.2.0 package supports address-bar search and
does not request the `contextMenus` permission.

Foldsby helps you find and organize your Chrome bookmarks. It processes your
data in your browser. Foldsby does not transmit bookmarks, notes, folder
keywords, personal topics, search queries or browsing activity to the developer or a third
party for processing or storage. It has no account system, analytics,
advertising or remote model.

Foldsby bundles its fonts and icons. The temporary suggestion card registers
its own font faces while open and removes them on dismissal. It never
requests a font from the saved site or a third-party service.

## Your choice at setup

Foldsby opens a welcome page when installed. It also asks after an update if
there is no saved agreement. Choose **Agree and open library** to let Foldsby
read your bookmark library, suggest folders and learn from your choices.
**Not now** closes the page. Until you agree, Foldsby does not load the bookmark
tree, generate suggestions or learn filing preferences. You can return through
the toolbar icon.

## What Foldsby accesses and why

- **Bookmarks and folders.** The `bookmarks` permission lets Foldsby read the
  tree and listen for changes. It uses titles, full URLs, folder paths, IDs,
  positions, save dates, sync status and editing restrictions to search, suggest
  folders, find related pages and identify duplicates. Foldsby asks before
  moving, renaming or deleting bookmarks or creating, renaming, moving or
  removing folders.
- **Folder suggestions.** When you open **Review folder names** or Settings, Foldsby checks
  the bookmark library on this device for recurring topics, title words and
  hostnames. It uses URLs to avoid counting common tracking copies twice.
  If you define topics, matching tags, titles and sites can support a proposed
  folder name or parent. These proposals start unchecked. Foldsby excludes
  private notes, page descriptions and URL paths from personal naming evidence.
  It never opens saved links for analysis or saves an analysis history. You choose which names, moves and
  keywords to apply. Chrome may sync approved folder edits independently.
- **Folder cleanup.** When you choose **Group folders** or **Review cleanup**, Foldsby checks
  the Settings snapshot for similar folders, empty folders and folders with
  one bookmark. To suggest a destination, it compares title words, hostnames,
  filtered URL paths, folder names, saved keywords and recurring terms in
  nearby bookmarks. Query strings and fragments are excluded from topic
  matching. Learned destinations are protected. Folders with keywords can
  receive suggestions while staying in place. For pages without a clear
  destination, Foldsby compares these clues with a built-in vocabulary and
  patterns in neighboring folders. The comparison runs in memory.
  Cleanup starts with nothing selected. Changing the filter or group
  clears the selection. Applying a cleanup that removes folders requires
  a second confirmation, including when a move or merge empties a folder.
- **Local analysis.** During cleanup, Foldsby uses the sites, topics and
  filtered title and path words of saved pages to order proposed groups.
  When enough folders qualify, it sets aside one bookmark per folder and
  tests how often a local classifier and a site-only comparison can predict
  the original folder. The classifier looks for recurring hostname terms,
  resource types and related subjects using bundled vocabulary. This test
  leaves every bookmark in place. It excludes private addresses, sensitive
  paths, duplicate pages and protected folders.
  Foldsby keeps the graph, classifier, scores and elapsed time in memory
  only. It does not save them, send them anywhere or contact the saved sites.
- **Collections and topics.** In **Chrome folders**, select **Next**, choose
  groups and select **Review changes** to see the proposed paths. Only
  **Move selected** creates new parent folders and moves the listed folders
  in Chrome. Chrome may sync these edits. In **Suggested topics** and **Smart
  collections**, Foldsby saves only the folder keywords you approve in
  this browser profile. These keyword edits leave the Chrome tree intact.
- **Search, notes and keywords.** Foldsby matches queries against bookmarks,
  notes, tags, folder keywords and saved page descriptions. Keywords help
  find bookmarks in a folder and its subfolders. Foldsby does not keep a
  search history.
- **Address bar.** Type `fb` and press **Tab** to activate Foldsby before
  typing a query. Foldsby matches the query locally. To open a result safely,
  it temporarily holds the query and displayed destinations in memory for
  the active search and up to 750 milliseconds after cancellation. If you pause
  on a review row, Foldsby can keep the window number alone for up to 15
  seconds after cancellation. Chrome supplies the text again when you press
  Enter. The panel receives a query for review or correction when you ask to see all
  matches or press Enter on a failed search. Foldsby stores no search
  history. Chrome handles ordinary address-bar input and its own history
  according to your browser settings.
- **Selected text.** After setup, highlight words on a page and choose
  **Search bookmarks with Foldsby** from Chrome’s right-click menu.
  The `contextMenus` permission lets Chrome pass the selection to Foldsby
  when you choose this command. Selected text can contain private information.
  Foldsby briefly holds the query in memory to deliver it to the side panel
  in the same window. It stays in the panel while you search. Foldsby does
  not put it in a URL, save it to disk or send it to a search service.
  This action works without site access.
- **Personal topics.** In **My topics**, you can enter names, aliases and
  broader topics. Foldsby matches these against titles, sites, URL path
  segments, tags, notes, optional saved descriptions, folder names and
  inherited keywords. This lets the library and address bar find a bookmark
  using an alias or broader topic. Suggested keywords based on the built-in
  vocabulary can use eligible titles, sites, non-sensitive path segments
  and folder names. For some local resources, Foldsby derives a broad
  search label from the address type without extracting private paths.
  Known Chrome tools can match diagnostic terms. For some IPv4 bookmarks
  Foldsby checks whether a short saved title ends in a recognized role
  such as API or Front End. These checks emit only predefined search
  terms. They do not open the destination or add the address, port,
  path or original title to the generated keywords.
  Computed matches stay in memory.
  **Suggest topics** builds a local preview from eligible web links,
  folder names, tags and a bundled vocabulary. Notes, saved descriptions
  and inherited keywords can contribute to preview counts but never supply
  new topic names. Only **Save changes** stores the selected additions.
  Saving a topic by itself leaves the Chrome tree unchanged. If you approve
  a topic as a Chrome folder name, Chrome may sync that name.
- **Folder choices.** Foldsby learns from approved moves and choices such as
  **Keep here** in an eligible folder. Keeping a bookmark, or moving it to a
  folder other than the one suggested, records that the suggested folder was
  not the right choice. A folder rename can update related preferences. With
  **Suggest folders on save** enabled, the first folder change within two
  minutes of a new save can also teach a preference. Chrome does not identify
  who made the change, so moves by Chrome Sync or another extension can count.
- **Save suggestions.** To suggest a folder, Foldsby compares the new
  bookmark’s title, site, and URL path with folders you already have. It can
  also use notes, tags, folder keywords, and opt-in page descriptions already
  stored on this device. It does not read form fields, visit the page again,
  or use nearby tabs.

## Background operation and site access

After you agree, a background worker can respond to new saves even when the
library is closed. Both suggestion switches are on by default. You can grant
optional HTTP and HTTPS access in **Settings → Preferences** using **Allow
site access** or when enabling a feature that needs it. The in-page card
needs site access. Saving page descriptions also needs its own separate
opt-in. The toolbar, library, side panel, address-bar search and selected
text search work without that access.

For an in-page suggestion, Foldsby compares the active tab’s full address
with the newly saved URL. It checks the tab, frame and document identifiers,
page visibility and interactions with the card. An isolated script displays
the card in the matching page’s top frame. The card displays the bookmark
title, folder paths and a reason, which can include a matching keyword. A
site may detect the card and observe interactions with it. Foldsby does not
record your general clicks, keystrokes or scrolling on websites. Its page
scripts do not read article text or website form entries. Foldsby does not
read Chrome’s browsing history or send your notes, keyword lists, filing
rules or Undo records to the site.

In **Settings → Preferences**, turn off **Show in-page suggestions** to
keep suggestions in the toolbar and library. Turn off **Suggest folders on
save** to stop new-save reviews and learning from native folder changes.
Page-description capture has its own switch. **Revoke site access** stops
in-page cards and new captures. These controls leave saved data intact.

## What stays on your device

Foldsby uses Chrome’s `storage` permission for local and session data.

- **Notes** include the bookmark ID and original URL. Notes can be up to 1,200
  characters each. A note can remain after its bookmark is deleted or its
  address changes. Review, edit or remove notes in the library.
- **Tags** are short labels you add to a bookmark. They stay encrypted with the
  other private collections and can be used to filter and search.
- **My topics** stores your vocabulary and parent relationships locally.
  Removing a topic preserves the text of existing tags and folder keywords.
  You can remove those independently on the bookmark or folder.
- **Page descriptions** are optional. If you enable capture and allow site
  access, Foldsby checks that the visible active page matches the new
  bookmark. It reads the page’s declared description, Open Graph description
  and keywords from that tab. It does not fetch the page or read article
  text. Saved descriptions can inform search and folder ranking offline.
- **Folder keywords** are linked to a folder ID and can contain up to 300
  characters per folder. They follow a folder across renames and moves. Clear
  the field and save to remove them. Deleted folders stop contributing to
  search when the library refreshes. Foldsby removes their stored keywords on
  the next successful keyword edit.
- **Filing rules** associate a site, part of a URL path or a topic with a folder
  name. They include usage counts and timestamps. Foldsby retains up to 300
  rules and can update or replace them as you make choices.

Foldsby encrypts notes, tags, topics, page descriptions, folder keywords and filing
rules with AES-256-GCM. It stores a non-extractable key in the extension’s
local IndexedDB database. Topics, folder keywords and filing rules are stored
as encrypted values in Chrome’s local extension storage. Notes, tags and page descriptions are kept as
encrypted IndexedDB records. Older `chrome.storage.local` collections migrate
on their first successful read. If migration fails, the original data remains
in place. Someone who can use your Chrome profile may still be able to view
your data through Foldsby.

Foldsby also stores your agreement, settings, theme, last export date
and a revision marker for changes to private data on this device.
These values and Chrome’s native bookmarks are outside Foldsby’s encryption.
Local records have no scheduled expiry. Removing Foldsby clears its extension
data, including the key. Changes to Chrome’s bookmarks and folders remain.

## Backup files

**Export backup** downloads an unencrypted JSON file containing these six
collections. Anyone with the file can read its contents, including private
URLs and notes. Store it securely. Uninstalling Foldsby leaves downloaded
files in place.

**Replace local data** replaces the included collections after confirmation.
Older backups without topics preserve your existing topics. A backup containing
an empty topic catalog clears your topics when you approve the import.
Chrome bookmarks, settings and Undo records are outside the backup. Import
checks destinations before showing the confirmation and again before
writing. Ambiguous destinations or missing folders for saved keywords can
prevent a restore. An unmatched note stays in review. Files are limited to
25 MB. Keep a copy of your current data before replacing it. An interrupted
restore can leave partial changes.

## Session data and Undo

Chrome’s in-memory extension storage holds the library tab ID so Foldsby can
reopen the same tab, the latest eligible save, any suggestion, IDs used to
avoid learning twice and recovery details for one bookmark move. These may
include full URLs, titles, folders, positions and changes to filing rules. A
newer eligible save replaces the previous review.

Bookmark move **Undo** is available for up to seven days within the current
session, unless you finish or replace it. Foldsby removes expired recovery
records when it next checks them. Chrome clears session storage on browser
restart and when the extension is disabled, reloaded, updated or removed.

**Folder edits**, including keywords approved through **Suggested topics**
or **Smart collections**, can be undone while their confirmation is open
in Settings.

**Chrome folder cleanup** keeps one session record with folder names, IDs,
positions and identity checks for moved items. Reopen **Review cleanup**
in the same session to undo the batch, including newly created parent
folders. **Keep changes** clears its recovery record.

**Deletion recovery** keeps the latest single deletion and the latest batch
in session storage. They can include original titles, URLs, folder positions,
notes, tags and page descriptions. These temporary copies are outside the
encrypted collections. Undo recreates bookmarks with new IDs. Later edits
or missing folders can prevent recovery.

## External services and Limited Use

Foldsby does not fetch saved pages, check links in the background or download
remote icons. When you open a bookmark, Chrome visits the destination and that
site receives a normal browser request. Chrome may independently sync bookmarks
and folder edits. For device-only bookmarks, turn off bookmark sync in Chrome.

Foldsby’s use of information received from Google APIs complies with the
Chrome Web Store User Data Policy, including its
[Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use).
Foldsby uses this information and derived preferences only for bookmark
management. It does not sell or transfer this data to third parties, use it
for advertising, credit or lending decisions, or give the developer access
to read it.

## Questions and support

Contact the developer through [Foldsby’s GitHub issues](https://github.com/santoshshinde2012/foldsby/issues).
Issues are public. Use sample data and omit personal details, private URLs,
notes and screenshots of your bookmarks. GitHub handles information you
choose to post under its own privacy policy.
