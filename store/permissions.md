# Foldsby privacy and permission answers

These answers cover the Manifest V3 development build after 1.2.0.
The original 1.2.0 package uses four required APIs. This build adds
`contextMenus` as a fifth. Use the answers that match the uploaded manifest.
Each block quote is a separate answer. No account declarations have been made.

## Single purpose

> Help people organize and find their Chrome bookmarks on this device by suggesting folders, searching saved pages and previewing changes to their bookmark library.

## bookmarks

> After setup consent, Foldsby reads bookmark titles, URLs, folder paths, save dates and identifiers to search the library, detect duplicates and recommend folders. It listens for new saves and folder changes so suggestions stay current and can learn from filing corrections. Local analysis can propose names and groups and compare existing placements without editing bookmarks. Foldsby uses the bookmarks API to carry out the user’s approved moves, folder creation, renames, merges and deletions, and to undo supported changes. The history API cannot provide or edit this folder structure.

## storage

> Foldsby uses chrome.storage.local to remember consent, settings, encrypted personal topics, folder keywords and filing rules between sessions. chrome.storage.session holds the library tab ID, recent saves and temporary recovery records, which can include bookmark URLs, titles and annotations needed for Undo. Encrypted notes, tags and optional page descriptions live in the extension’s IndexedDB. No chrome.storage.sync or external storage service is used. The user can export an unencrypted local JSON backup.

## scripting

> Foldsby runs packaged code in an isolated world on the matching active page after an eligible new save, with optional site access. One script displays a temporary folder suggestion and handles the user’s choice. If the user separately enables page description capture, another reads the page’s declared description, Open Graph description and keyword metadata for local search. Neither reads article text or website form fields. The extension does not install a persistent content script.

## sidePanel

> Foldsby opens its packaged bookmark library in Chrome’s side panel so users can search, annotate and organize bookmarks beside their current page. The panel works without site access and needs no remote content.

## contextMenus

> After setup consent, users can highlight words on a page and choose “Search bookmarks with Foldsby” in Chrome’s right-click menu. Chrome provides the selected text when the user invokes this command. Foldsby briefly holds the query in memory to deliver it to the side panel in that window, where it stays while the user searches bookmarks locally. The command needs no host access, injected scripts or clipboard permission. Foldsby does not save the selection to disk, include it in a URL or send it to a server.

## Optional host permissions

The same answer covers `http://*/*` and `https://*/*`. Neither is a required
host permission. Use this explanation for each origin if shown separately.

> Users can save pages on different HTTP and HTTPS sites. Chrome’s bookmark star and Ctrl+D or Command+D do not grant an extension activeTab access. Foldsby requests optional access in Settings so it can compare the active tab’s URL with a new save and show a temporary suggestion on the matching eligible page. Saving that page’s declared description and keywords requires a separate opt-in. Users can revoke site access. The toolbar, library, side panel, address-bar search and selected text search work without it. Foldsby never fetches saved pages for analysis.

## Remote code

Select **No** for the included build.

> All executable code, ranking logic, dictionaries, styles, translations, icons and fonts are packaged with Foldsby. It downloads no scripts, models, remote configuration or executable content. Extension pages block outbound connections through their content security policy. Opening a bookmark is a user-directed navigation.

## Data use

Review the current dashboard wording against the packaged policy. Local
processing still needs to be disclosed. For fields asking about data
**collected or used**, review these categories.

| Category        | What Foldsby uses on the device                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web history     | Bookmark URLs, titles, folder paths and dates, plus the active URL comparison for eligible saves. Foldsby has no history permission and does not read Chrome’s browsing history.        |
| Website content | Saved titles and text users explicitly choose to search from the right-click menu. Capturing page descriptions and keywords requires site access and separate consent.                  |
| User activity   | Deliberate filing decisions and corrections, card actions and search input used to provide bookmark features. No general website click, scroll or keystroke logging. No search history. |

Foldsby also processes notes, tags, personal topics and folder keywords locally.
Free-form text can contain personal details. The extension does not request
identity, payment, health, authentication, location or communication data.
If a specific question asks about information **transmitted off the device
by Foldsby**, no such transfer is used to process or store bookmarks.
Opening a link visits the destination. Chrome Sync, if enabled, operates
independently. Backups chosen by the user are unencrypted local files.

## Publisher review

Only the publisher can confirm statements about their use of data. Review
these commitments before checking any certification boxes.

- No sale of user data or transfer to third parties outside approved uses.
- No use or transfer for purposes unrelated to organizing and finding bookmarks.
- No use or transfer to determine creditworthiness or for lending.

Publish the approved [privacy policy](../docs/privacy.md) at the
[public policy URL](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
before submission. Verify it opens without signing in and matches this build.

See Google’s [privacy form guide](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy),
[user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
[Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
and [activeTab guidance](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
