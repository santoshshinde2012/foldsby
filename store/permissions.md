# Foldsby privacy and permission answers

These draft answers match Foldsby **1.4.0** for Chrome (Manifest V3).
Each quoted paragraph fits one dashboard field. Version 1.4.0 keeps the
same five required APIs and optional HTTP and HTTPS site access as the previous release.
The existing `contextMenus` permission now covers two toolbar review
commands as well as selected-text search. The `fb` address bar keyword
requires no separate host or search-provider permission.

## Single purpose

> Organize and find Chrome bookmarks locally by suggesting folder names and groups, adding searchable context and searching saved pages from Chrome’s address bar or side panel.

## bookmarks

> After consent, Foldsby reads bookmark titles, URLs, folder paths, dates, IDs and editing restrictions to search bookmarks and suggest names, groups and destinations. It listens for saves and changes to refresh the library and learn from filing corrections. Reviews compare existing and proposed paths without changing Chrome. Foldsby rechecks the tree before it applies approved edits, including renaming existing folders, creating subfolders and moving selected bookmarks. The API also supports user-requested edits, duplicate removal and Undo.

## storage

> Foldsby uses chrome.storage.local for consent, settings, encrypted topics, folder keywords and filing preferences. Notes, tags and optional page descriptions are encrypted in the extension’s IndexedDB. Chrome session storage holds the library tab ID, recent save suggestions and recovery records for approved changes. Cleanup recovery uses folder names, IDs, positions and checks for subsequent edits. Other recovery records can include URLs, titles and annotations. Foldsby does not use Chrome sync storage or external storage services. Users may export an unencrypted JSON backup.

## scripting

> With optional site access, Foldsby runs packaged code in an isolated environment in the top frame of the active page only when it matches an eligible new bookmark. One script shows the temporary folder suggestion and handles the user’s choice. A separate opt-in lets another script read the page’s declared description, Open Graph description and keyword metadata for local search. Neither script reads article text or website form fields. There is no persistent content script.

## sidePanel

> Foldsby opens the bookmark library beside the current page. This lets users compare results, search again, edit notes and review folder changes without navigating away. The panel also receives local searches from the address bar and the selected-text command in the same window. It needs no site access or remote content.

## contextMenus

> After consent, right-clicking the Foldsby toolbar icon offers “Review folder names” and “Group folders”. Both open a local preview using a fixed destination without using text or addresses from the current page. Separately, “Search bookmarks with Foldsby” lets users search from selected text. Foldsby uses up to 200 characters to search bookmarks in the same window’s side panel. The pending query stays in memory until delivery or a 15-second timeout. Foldsby does not save search history, add selections to URLs or send them to a server. These commands need no site access, page script or clipboard access.

## Optional host permissions

The same answer covers `http://*/*` and `https://*/*`. Neither is a required
host permission. Use this explanation for each origin if shown separately.

> Bookmarks can come from any HTTP or HTTPS site. Chrome’s bookmark star, Ctrl+D and Command+D do not grant activeTab access to Foldsby. Users may grant site access in Settings to compare the active tab’s URL with a newly saved URL and show a temporary folder suggestion on that page. Capturing the page’s declared description and keywords requires a separate opt-in. Users can revoke access at any time. Folder analysis, the library, toolbar, side panel, address-bar and selected-text search work without it.

## Remote code

Select **No** for the included build.

> All executable code, ranking logic, dictionaries, styles, translations, icons and fonts are packaged with Foldsby. It downloads no scripts, models, remote configuration or executable content. Extension pages block outbound connections through their content security policy. Opening a bookmark is a user-directed navigation.

## Data use

The [Chrome Web Store data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
requires disclosure of on-device processing. For questions about data
**collected or used**, the proposed categories are below. Check the current
dashboard definitions against this build before certifying.

| Category        | What Foldsby uses on the device                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web history     | Bookmark URLs, titles, folder paths and dates, plus the active URL comparison for eligible saves. Foldsby has no history permission and does not read Chrome’s browsing history.        |
| Website content | Saved titles and text users explicitly choose to search from the right-click menu. Capturing page descriptions and keywords requires site access and separate consent.                  |
| User activity   | Deliberate filing decisions and corrections, card actions and search input used to provide bookmark features. No general website click, scroll or keystroke logging. No search history. |

Review **Personally identifiable information** against the dashboard’s
definition as well. In a supported developer folder, Foldsby can compare a
public X or Twitter username in a bookmark title with the profile URL to
recognize a community link. This comparison takes place on the device.
It creates no account or separate username record. The username is never
copied into a suggested group name.

Notes, tags, personal topics, folder keywords and selected text can contain
private information. Foldsby does not separately request identity, payment,
health, authentication, location or communication details. Review those
categories again if the extension’s purpose or data flows change.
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

Before submission, open the
[public privacy policy](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
while signed out. Check that the page shows January 1, 2027, matches the
[1.4.0 policy](../docs/privacy.md) and describes the build you plan to submit.

See Google’s [privacy form guide](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy),
[permission policy](https://developer.chrome.com/docs/webstore/program-policies/permissions),
[Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
and [activeTab guidance](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
