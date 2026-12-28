# Chrome Web Store privacy fields

Each quoted field below is ready to paste. The explanations correspond to
the manifest in version 1.1.1. Site access is optional and requested only
when a feature needs it.

## Single purpose

> Help people organize and find their existing Chrome bookmarks by suggesting folders, reviewing duplicates and searching their library on this device.

## bookmarks

> Foldsby reads the bookmark tree after consent to search titles, URLs, folders and save dates, detect duplicates, and recommend folders. Save suggestions can also use notes, tags, folder keywords, and optional page descriptions already stored on the device. In Settings, Foldsby analyzes recurring bookmark titles and site names locally to suggest more specific folder names, moves into existing folders and search keywords. Cleanup starts with nothing selected and requires a second confirmation before any folder removal. Duplicate strategies preview the copies to delete before confirmation. It listens for saves and changes so suggestions stay current and can learn from filing corrections. It uses Chrome’s bookmark API to apply user-approved moves, folder reorganizations, cleanup, renames, bookmark deletions and Undo.

## storage

> Local storage keeps setup consent, suggestion settings and encrypted folder keywords and filing preferences. Larger encrypted collections such as notes, tags and optional page metadata are stored in the extension’s IndexedDB. Session storage holds the latest eligible save, the library tab ID, temporary learning identifiers and recovery data for moves, cleanup and deletions. Deleted bookmark snapshots may include URLs, notes, tags and page descriptions. User-requested backups are unencrypted local JSON files. Foldsby does not use chrome.storage.sync.

## scripting

> Foldsby injects a packaged, temporary suggestion card into the matching active page after an eligible new bookmark is created, and only after the user grants optional site access. If the user separately enables capture, an isolated script reads only the matching active page’s declared description, Open Graph description and keyword meta tags. It does not read article text or website form fields.

## sidePanel

> The side panel shows the same local library so people can search and file bookmarks beside the current page. It uses the packaged library UI and does not load remote content.

## Optional host permissions

Applies to both `http://*/*` and `https://*/*`. Requested from Settings only when the user enables in-page review cards or opt-in page metadata capture.

> Users can bookmark a page on any HTTP or HTTPS site. Chrome’s own bookmark shortcut and star do not grant activeTab access to an extension. Foldsby asks for site access only when the user wants an in-page card or optional page descriptions. Toolbar, library, side panel and address-bar search work without that access. It does not run a persistent site script or fetch saved pages.

## Remote code

Select **No**.

> All executable code, ranking logic, translations and styles are bundled in the extension. Foldsby does not download scripts, models, remote configuration or executable content. Its extension pages block outbound connections through their content security policy.

## Data use

Foldsby handles user data locally. On the form asking which data is **collected or used**, disclose **Web history** for bookmark URLs, titles, save dates and the active address comparison. This describes the data category even though the extension has no Chrome history permission. The policy also covers website content such as opt-in descriptions and keywords, user-authored notes, tags, folder keywords, search terms, filing decisions and card interactions. Foldsby does not record page clicks, scrolling, keystrokes or general browsing behavior. It does not scrape article text or access personal communications.

Read the dashboard’s current definitions before certifying. If a field asks only about data **transmitted off the device by the extension**, Foldsby sends none. Do not omit the local handling described in the policy. The package has no identity, authentication, health, financial, location, analytics or advertising feature.

The implementation supports the following developer declarations. The account holder should verify these commitments for the publisher before submitting.

- No sale or transfer of user data to third parties.
- No use or transfer for purposes unrelated to organizing and finding bookmarks.
- No use or transfer for creditworthiness or lending decisions.

## Public privacy policy URL

<https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md>

The public project homepage links directly to the policy. Keep it in sync with the product, including Chrome Sync, local encryption, retention and deletion. See the [privacy form instructions](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), [Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use) and [activeTab documentation](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
