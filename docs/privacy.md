# Foldsby privacy policy

**Last updated December 28, 2026** · Foldsby 1.1.0 for Chrome

Foldsby helps you find and organize your Chrome bookmarks. It processes your
data in your browser. The extension sends no bookmarks, notes, folder keywords,
searches or browsing activity to the developer or any external service.
It has no account system, analytics, advertising or remote model.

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
  moving, renaming or deleting bookmarks, or renaming or moving folders.
- **Folder suggestions in Settings.** When you open Settings, Foldsby checks
  the bookmark library on this device for recurring topics, title words and
  hostnames. It uses URLs to avoid counting common tracking copies twice.
  It does not visit saved pages, use private notes to generate suggestions or
  store a separate analysis history. You choose which names, moves and
  keywords to apply. Chrome may sync approved folder edits independently.
- **Folder cleanup.** When you choose **Review cleanup**, Foldsby checks
  the Settings snapshot for similar folders, empty folders and folders with
  one bookmark. To suggest a destination, it compares title words, hostnames,
  filtered URL paths, folder names, saved keywords and recurring terms in
  nearby bookmarks. Query strings and fragments are excluded from topic
  matching. Learned destinations are protected. Folders with keywords can
  receive suggestions while staying in place. For pages without a clear
  destination, Foldsby compares these clues with a built-in vocabulary and
  patterns in neighboring folders. A leftover one-bookmark folder can also
  use the same local folder ranker as a new save, including notes, tags, and
  folder keywords already stored on this device. The comparison runs in memory.
  It never loads the saved pages or downloads a model. Topic review cannot change
  bookmarks, folders or search keywords. Applying a move, merge or empty-folder
  suggestion is a separate confirmed action. Empty folders are removed only
  after an extra confirmation.
- **Search, notes and keywords.** Foldsby matches queries against bookmarks,
  notes and your folder keywords. Keywords help find bookmarks in a folder and
  its subfolders. Foldsby does not keep a search history.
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
library is closed. Both suggestion switches are on by default. In-page cards
and optional page-description capture ask for HTTP and HTTPS site access from
Settings. Toolbar, library, side panel and address-bar search work without
that access.

For an in-page suggestion, Foldsby compares the active tab’s full address
with the newly saved URL. It checks the tab, frame and document identifiers,
page visibility and interactions with the card. An isolated script displays the card
in the matching page’s top frame. It can display the bookmark title,
folder paths and a reason for the suggestion. A site may detect the card and
observe interactions with it. Foldsby does not read article text, website form
entries or Chrome’s browsing history. It does not send the site your notes,
folder keywords, filing rules or Undo records.

In **Settings → Preferences**, turn off **Show in-page suggestions** to keep suggestions in
the toolbar and library only. Turn off **Suggest folders on save** to stop
new-save reviews and learning from native folder changes. Neither switch
erases saved preferences. To restrict site access itself, open
`chrome://extensions`, choose **Details** for Foldsby and adjust **Site access**.

## What stays on your device

Foldsby uses Chrome’s `storage` permission for local and session data.

- **Notes** include the bookmark ID and original URL. Notes can be up to 1,200
  characters each. A note can remain after its bookmark is deleted or its
  address changes. Review, edit or remove notes in the library.
- **Tags** are short labels you add to a bookmark. They stay encrypted with the
  other private collections and can be used to filter and search.
- **Page descriptions** are stored only when you enable capture in Settings.
  Foldsby then keeps the declared meta description, Open Graph description and
  keywords from the saved tab. Article text is never read.
- **Folder keywords** are linked to a folder ID and can contain up to 300
  characters per folder. They follow a folder across renames and moves. Clear
  the field and save to remove them. Deleted folders stop contributing to
  search when the library refreshes. Foldsby removes their stored keywords on
  the next successful keyword edit.
- **Filing rules** associate a site, part of a URL path or a topic with a folder
  name. They include usage counts and timestamps. Foldsby retains up to 300
  rules and can update or replace them as you make choices.

Foldsby encrypts notes, tags, page descriptions, folder keywords and filing
rules with AES-256-GCM. It stores a non-extractable key in the extension’s
local IndexedDB database. Notes, tags and page descriptions are kept as
encrypted IndexedDB records. Older `chrome.storage.local` collections migrate
on their first successful read. If migration fails, the original data remains
in place. Someone who can use your Chrome profile may still be able to view
your data through Foldsby. You can export and import these private collections
as a local JSON backup.

The saved agreement, suggestion settings and theme preference also stay local.
These settings and Chrome’s native bookmarks are outside Foldsby’s encryption.
Local records have no scheduled expiry. Removing Foldsby clears its extension
data, including the key. Changes to Chrome’s bookmarks and folders remain.

## Session data and Undo

Chrome’s in-memory extension storage holds the latest eligible save, any
suggestion, IDs used to avoid learning twice and recovery details for one
bookmark move. These may include full URLs, titles, folders, positions and
changes to filing rules. A newer eligible save replaces the previous review.

Bookmark move **Undo** is available for up to seven days within the current
session, unless you finish or replace it. Foldsby removes expired recovery
records when it next checks them. Chrome clears session storage on browser
restart and when the extension is disabled, reloaded, updated or removed.

**Folder edits** have a separate Undo kept in memory only while the Settings
dialog stays open. Later changes can prevent recovery. Deleting a duplicate
bookmark can be undone in the current session from the library.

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
