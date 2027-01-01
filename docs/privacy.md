# Foldsby privacy policy

**Updated January 1, 2027** · Foldsby for Chrome 1.4.0

Foldsby helps you organize and find the bookmarks in your Chrome profile.
It analyzes your library and answers searches on your device. Foldsby never
sends your bookmarks, notes, tags, topics, keywords, page descriptions,
search queries, selected text or filing choices
to the developer or a third party for processing or storage. It has no
account system, analytics, advertising or remote model. Foldsby bundles its code,
fonts, icons and built-in topic vocabulary with the extension.

You can review folder suggestions without changing Chrome. If you approve
edits, Chrome may sync them to other devices. If you open a saved site,
Chrome visits it. Your private Foldsby data stays in this profile unless
you choose to export a backup.

Using the earlier version? Read the [Foldsby 1.3.0 privacy policy](https://github.com/santoshshinde2012/foldsby/blob/8ae35ebcfd4d666ed52bbb39acd57bc808b59a03/docs/privacy.md).

## Your choice at setup

Foldsby opens a welcome page when installed. It also asks after an update if
there is no saved agreement. Choose **Agree and open library** to let Foldsby
read your bookmark library, suggest folders and learn from your choices.
**Not now** closes the page. Until you agree, Foldsby does not load the bookmark
tree, generate suggestions or learn filing preferences. You can return through
the toolbar icon.

## Organizing existing bookmarks

The `bookmarks` permission lets Foldsby read the bookmark tree and listen
for changes. It uses titles, full URLs, folder paths, IDs, positions, save
dates, sync status and editing restrictions to search, suggest folders,
find related pages and identify duplicates. Foldsby changes bookmarks or
folders only when you choose to make an edit, apply changes or undo them.
You can close a preview without applying anything.

- **Toolbar shortcuts.** After setup, the `contextMenus` permission adds
  **Review folder names** and **Group folders** to the right-click menu on
  Foldsby’s toolbar icon. Each opens a review in the library. Only a fixed
  command name goes into the library address. These shortcuts do not use
  the current page’s text or address, require site access or approve edits.
- **Folder suggestions.** Foldsby looks for recurring subjects in a folder
  and its subfolders. It compares saved titles and sites, uses URLs to
  avoid counting tracking copies twice and checks how many different
  branches support a broader name. If you define personal topics, matching
  tags, titles and sites can support a proposed name or parent. Foldsby
  excludes private notes, page descriptions and URL paths from personal
  naming evidence. Personal and mixed-topic name suggestions start
  unchecked. Foldsby never opens saved links for analysis or saves an
  analysis history.
- **Approving changes.** Selecting a suggestion only updates the preview.
  Choose **Review changes** to compare the current and proposed paths.
  **Apply selected** saves the edits you approved. A folder rename updates
  the existing folder in Chrome. If you apply only **Add keywords**, the
  search keywords stay on this device and the folder keeps its name and
  location. You decide separately whether to group the bookmarks inside it.
- **Mixed folders.** In **Group folders**, Foldsby checks the titles and
  sites of bookmarks saved directly in the same folder. When subjects
  repeat, it can suggest subfolders. For remaining links in a developer
  folder, it also checks the folder name and recognized address patterns.
  For example, it can compare a public X or Twitter username in a saved
  title with the profile address, or recognize an image export from its
  title and URL path. It can also recognize Chrome’s inspector and its devices tab
  from a saved address and title. These checks run in memory and use fixed
  group names. They do not copy usernames or URL details into group names.
  Private notes, tags and saved page descriptions do not supply the groups.
- **Moving selected groups.** No mixed group starts selected. The preview
  lists the affected bookmarks and their proposed destinations. Only
  **Move selected** creates the chosen subfolders and moves their listed
  bookmarks. Foldsby rechecks the live tree and group membership before
  applying changes. If the evidence has changed, the review may need to be
  repeated. If a move fails, Foldsby attempts to reverse completed steps.
- **Folder cleanup.** When you choose **Group folders** or **Review cleanup**, Foldsby checks
  a local snapshot of your library for similar folders, empty folders and
  folders with one bookmark. To suggest a destination, it compares title words, hostnames,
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

## Searching your library

Foldsby matches queries against bookmarks, notes, tags, folder keywords and
saved page descriptions. Folder keywords apply to bookmarks in that folder
and its subfolders. Foldsby keeps no search history.

- **Address bar.** Type `fb` and press **Tab** to activate Foldsby before
  typing a query. Foldsby matches the query locally. To open a result safely,
  it temporarily holds the query and displayed destinations in memory for
  the active search and up to 750 milliseconds after cancellation. If you pause
  on a review row, Foldsby can keep the window number alone for up to 15
  seconds after cancellation. Chrome supplies the text again when you press
  Enter. You can send a query to the side panel by choosing the review
  option, typing a query such as `? system design` in Foldsby mode or
  pressing Enter on a search with no matches. Chrome handles ordinary
  address-bar input and its own history according to your browser settings.
- **Selected text.** After setup, highlight words on a page and choose
  **Search bookmarks with Foldsby** from Chrome’s right-click menu.
  The `contextMenus` permission lets Chrome pass the selection to Foldsby
  when you choose this command. Selected text can contain private information.
  This action works without site access or clipboard access.
- **Side panel.** The `sidePanel` permission lets Foldsby open its library
  beside your current page. For a selection or address-bar search sent to
  the panel, the worker prepares a query of up to 200 characters and keeps
  it in memory for delivery to the same window. It discards the pending
  copy after delivery or after a 15-second timeout. The query stays visible
  in the panel while you search. Foldsby does not put it in a URL,
  save it to disk or send it to a search service.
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
- **Suggest topics** builds a local preview from eligible web links,
  folder names, tags and a bundled vocabulary. Notes, saved descriptions
  and inherited keywords can contribute to preview counts but never supply
  new topic names. Only **Save changes** stores the selected additions.
  Saving a topic by itself leaves the Chrome tree unchanged. If you approve
  a topic as a Chrome folder name, Chrome may sync that name.

## When you save a bookmark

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
optional access to HTTP and HTTPS sites in **Settings → Preferences**
using **Allow site access** or when enabling a feature that needs it.
Access covers these sites because you can bookmark pages on many domains.
The in-page card needs site access. Saving page descriptions also needs its own separate
opt-in. The toolbar, library, side panel, address-bar search and selected
text search work without that access.

For an in-page suggestion, Foldsby compares the active tab’s full address
with the newly saved URL. It checks the tab, frame and document identifiers,
page visibility and interactions with the card. The `scripting` permission
lets Foldsby run packaged code in an isolated environment in the matching
page’s top frame. This code runs only for the card or optional metadata
capture. Both checks skip incognito tabs.

The card displays the bookmark title, folder paths and a reason, which
can include a matching keyword. A site may detect the card and observe
interactions with it. Foldsby does not record your general clicks,
keystrokes or scrolling on websites. Its page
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
It does not use `chrome.storage.sync`.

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

Foldsby encrypts notes, tags, topics, page descriptions, folder keywords
and filing rules with AES-256-GCM. It stores a non-extractable key in the extension’s
local IndexedDB database. Topics, folder keywords and filing rules are stored
as encrypted values in Chrome’s local extension storage. Notes, tags and page descriptions are kept as
encrypted IndexedDB records. Older `chrome.storage.local` collections migrate
on their first successful read. If migration fails, the original data remains
in place. Someone who can use your Chrome profile may still be able to view
your data through Foldsby.

Foldsby also stores your agreement, settings, last export date and a
revision marker for changes to private data on this device. Your theme
preference is kept in the extension’s local browser storage.
These values and Chrome’s native bookmarks are outside Foldsby’s encryption.
Local records have no scheduled expiry. Removing Foldsby clears its extension
data, including the key. Changes to Chrome’s bookmarks and folders remain.

## Exporting and replacing your data

**Export backup** downloads an unencrypted JSON file containing your notes,
tags, topics, page descriptions, folder keywords and filing rules. Anyone
with the file can read its contents, including private URLs and notes.
Store it securely. Uninstalling Foldsby leaves downloaded files in place.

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

**Folder name, location and keyword edits** can be undone while their
confirmation is open. This includes keywords approved through **Suggested
topics** or **Smart collections**.

**Folder cleanup and mixed groups** share one recovery record in Chrome’s
session storage. It contains a batch identifier, folder names, IDs, original
positions, destination IDs and checks used to detect later edits. For moved
bookmarks, these checks use a digest of the bookmark ID, title, URL, date
added and sync status. Only the digest is saved for this check. The recovery record
contains no separate copy of a page title, URL or note.

Reopen **Group folders** or **Review cleanup** during the same session to
undo the batch. Foldsby checks for intervening edits before returning items
to their prior locations and removing newly created folders. Later changes
or an interrupted operation can prevent full recovery. A completed **Undo**
or **Keep changes** clears the record.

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
