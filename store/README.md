# Foldsby 1.3.0 · Chrome Web Store review

Open **start.html** in the extracted review kit. The five steps let you check
the package, switch between 16 listings, play the demo, compare screenshots
and review privacy answers. No step uploads files or signs declarations.

**Upload only `foldsby-1.3.0.zip` after approval.** It contains the extension
with its manifest at the root. The separate `foldsby-1.3.0-store-kit.zip`
contains that same ZIP plus the review materials.

## Listing fields

| Field                | Proposed value                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Name                 | Foldsby · Smart Bookmarks                                                                                                        |
| Summary              | Organize bookmarks with folder suggestions. Search by topic from Chrome’s address bar. Foldsby works offline without an account. |
| Version              | 1.3.0 · Manifest V3 · Chrome 116+                                                                                                |
| Category             | Workflow & Planning                                                                                                              |
| Language             | English default · [16 localized descriptions](descriptions/)                                                                     |
| Detailed description | [English listing](descriptions/en.txt)                                                                                           |
| Release notes        | [Changes since 1.2.0](whats-new.txt)                                                                                             |
| Homepage             | <https://github.com/santoshshinde2012/foldsby>                                                                                   |
| Support              | <https://github.com/santoshshinde2012/foldsby/issues>                                                                            |
| Privacy policy       | <https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md>                                                         |
| Distribution         | Free, public, all publisher-approved regions · No in-app purchases                                                               |
| Content              | No mature content supplied by the extension                                                                                      |
| Optional fields      | Leave analytics and verified site blank unless the publisher supplies them.                                                      |

Chrome reads the localized name and summary from the package. Review the
matching description for each language. Check the dashboard preview and
confirm the publisher, contact details, visibility, country selection and
content rating.

## Global screenshots in upload order

| File                                                   | What it demonstrates                                                                         |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| [01 · Library](screenshots/01-library.png)             | Review folder names, group folders and explore topics in one library.                        |
| [02 · Folder names](screenshots/02-folder-names.png)   | Compare the proposed names System Design and Design Patterns with the original folder paths. |
| [03 · Group folders](screenshots/03-group-folders.png) | Review two folder moves under Visual arts before changing Chrome.                            |
| [04 · Address bar](screenshots/04-address-bar.png)     | Search for system design in Chrome with fb and Tab.                                          |
| [05 · Side panel](screenshots/05-side-panel.png)       | Search selected text beside the article without leaving the page.                            |

These are full-bleed 1280 × 800 RGB PNGs from disposable profiles with
networking disabled. The bookmarks and article are examples. To emphasize
a different feature, substitute [Ctrl+D](alternates/save.png) or
[topic search](alternates/topic-search.png) for one of the five.

The [128 × 128 icon](../icons/icon-128.png) is in the package. Use the
text-free [small tile](promos/small.png) (440 × 280) and
[marquee](promos/marquee.png) (1400 × 560) across locales.

## Video

[Watch the demo](demo/foldsby-demo.mp4) · [Captions](demo/foldsby-demo.srt) ·
[Thumbnail](demo/foldsby-poster.png) · [YouTube title and description](demo/youtube.txt)

The 54-second light-theme recording shows folder previews, approved sample
changes in Chrome’s Bookmark Manager, two address-bar queries and side-panel
review. It uses six sample bookmarks, English on-screen captions and no
audio. The video field is optional and takes a YouTube URL. After approval,
publish the MP4 to the intended channel and paste the watch URL into the
dashboard, or omit the field. Check the thumbnail and captions on playback.

## Final review before submission

1. Confirm this version exceeds the last dashboard upload. Use the existing
   Foldsby item if one exists. Check the developer account and verification.
2. Check that the [public policy](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
   opens while signed out and matches the [1.3.0 policy in the kit](../docs/privacy.md).
3. Review [permission answers and data use](permissions.md). The new
   `contextMenus` permission enables search from selected text. HTTP and HTTPS
   site access remain optional. Confirm the dashboard declarations yourself.
4. Review the [short testing instructions](reviewer-notes.txt) and
   [extended test plan](test-plan.txt). Neither login nor payment is required.
5. After approval, upload the extension ZIP and check the store preview.
   Choose deferred publishing if you want to approve publication separately.

## Rebuild

From the repository root, run `pnpm check`, `pnpm e2e` and `pnpm e2e:native`.
Follow the [native save test](https://github.com/santoshshinde2012/foldsby/blob/main/docs/native-test.md)
in a disposable profile. Use Python 3.10+ to run `python3 scripts/package-store.py`.
Extract the review kit and run `shasum -a 256 -c SHA256SUMS.txt` from its root.

See Google’s [store listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing),
[graphic assets](https://developer.chrome.com/docs/webstore/images),
[privacy](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy),
[distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)
and [version updates](https://developer.chrome.com/docs/webstore/update) guides.
