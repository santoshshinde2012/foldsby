# Foldsby for the Chrome Web Store

Use the [Developer Dashboard](https://chrome.google.com/webstore/devconsole) with the registered publisher account. Only the extension ZIP is uploaded as the package. The screenshots, copy and promotional art are separate listing fields.

## Store listing

| Field                  | Value                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Name from manifest     | Foldsby · Smart Bookmarks                                                                                     |
| Summary from manifest  | Find bookmarks and get folder suggestions as you save. Foldsby learns your choices locally and works offline. |
| Item                   | Extension, Manifest V3, version 1.1.1                                                                         |
| Minimum browser        | Chrome 116                                                                                                    |
| Suggested category     | Workflow & Planning                                                                                           |
| Default language       | English                                                                                                       |
| Detailed description   | [English copy](descriptions/en.txt) and [all 16 language files](descriptions/)                                |
| Homepage               | <https://github.com/santoshshinde2012/foldsby>                                                                |
| Support                | <https://github.com/santoshshinde2012/foldsby/issues>                                                         |
| Privacy policy         | <https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md>                                      |
| Suggested distribution | Free, public, all supported regions, no in-app purchases                                                      |
| Optional fields        | Leave video, analytics ID and verified site blank                                                             |

Use each plain-text file for the corresponding locale. Use the five screenshots as the global set. The screenshots show the real extension with example data and the first shows Chrome’s native Ctrl+D editor in Chrome for Testing.

## Artwork in upload order

| Asset                                                            | What the viewer sees                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------ |
| [01 · Save](screenshots/01-save.png)                             | Chrome’s editor and the in-page Travel suggestion            |
| [02 · Folder settings](screenshots/02-folder-context.png)        | Search terms attached to Travel                              |
| [03 · Search](screenshots/03-search.png)                         | The same terms find bookmarks across subfolders in dark mode |
| [04 · Folder suggestions](screenshots/04-folder-suggestions.png) | Review folder names, moves and search keywords together      |
| [05 · Library](screenshots/05-library.png)                       | Review from the library, with reasons for a suggestion       |

All five are full-bleed 1280 × 800 RGB PNGs. The [128 px icon](../icons/icon-128.png) is included in the extension ZIP. Upload the text-free [440 × 280 small tile](promos/small.png) and [1400 × 560 marquee](promos/marquee.png) in their own fields.

## Before submitting

1. Run `pnpm check`, `pnpm e2e` and the [native save test](../docs/native-test.md). Run `python3 scripts/package-store.py` to write `foldsby-1.1.1.zip` and `foldsby-1.1.1-store-kit.zip`. The installer contains only the contents of `dist/` with `manifest.json` at the ZIP root. Check the version and the absence of secrets, source maps and development files.
2. Open the existing item if one exists. Otherwise choose **New item** and upload the extension ZIP. Complete the listing and use the [privacy answers](permissions.md). The two optional site permissions enable automatic cards and page descriptions. The library and toolbar work without them. The item uses no remote code.
3. Verify account contact details, regional availability, publisher status and the data declarations against the actual dashboard. Complete any identity or trader verification requested by Google. These are account-level decisions.
4. No credentials are required. Use the [reviewer instructions](reviewer-notes.txt) where the dashboard permits a testing note. The test account fields can stay empty.
5. Preview the listing and policy link, then submit for review when authorized. Choose deferred publishing if the publisher wants a separate final release decision. Verify the public listing and install it in a fresh profile after approval.

See Google’s [listing guide](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [artwork specifications](https://developer.chrome.com/docs/webstore/images), [distribution guide](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution) and [publishing instructions](https://developer.chrome.com/docs/webstore/publish).
