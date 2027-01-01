# Foldsby 1.4.0 · Chrome Web Store review

Open **start.html** in the extracted review kit. The five steps let you check
the package, switch between 16 listings, play the demo, compare screenshots
and review privacy answers. No step uploads files or signs declarations.

**Upload only `foldsby-1.4.0.zip` after approval.** It contains the extension
with its manifest at the root. The separate `foldsby-1.4.0-store-kit.zip`
contains that same ZIP plus the review materials.

## Listing fields

| Field                | Proposed value                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Name                 | Foldsby · Smart Bookmarks                                                                                                        |
| Summary              | Organize bookmarks with folder suggestions. Search by topic from Chrome’s address bar. Foldsby works offline without an account. |
| Version              | 1.4.0 · Manifest V3 · Chrome 116+                                                                                                |
| Category             | Workflow & Planning                                                                                                              |
| Language             | English default · [16 localized descriptions](descriptions/)                                                                     |
| Detailed description | [English listing](descriptions/en.txt)                                                                                           |
| Release notes        | [Changes since 1.3.0](whats-new.txt)                                                                                             |
| Global promo video   | <https://www.youtube.com/watch?v=wdq4XzgEp0c> · After publication of 1.4.0                                                       |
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
| [03 · Group folders](screenshots/03-group-folders.png) | Preview two new subfolders and five bookmark moves inside Developer.                         |
| [04 · Address bar](screenshots/04-address-bar.png)     | Find System Design bookmarks in Chrome’s address bar with fb and Tab.                        |
| [05 · Side panel](screenshots/05-side-panel.png)       | Compare three Design Patterns matches beside the article.                                    |

These are full-bleed 1280 × 800 RGB PNGs from disposable profiles with
networking disabled. The bookmarks and article are examples. To emphasize
a different feature, substitute [Ctrl+D](alternates/save.png) or
[topic search](alternates/topic-search.png) for one of the five.

The [128 × 128 icon](../icons/icon-128.png) is in the package. Use the
text-free [small tile](promos/small.png) (440 × 280) and
[marquee](promos/marquee.png) (1400 × 560) across locales.

## Video

[Watch on YouTube (1:45)](https://www.youtube.com/watch?v=wdq4XzgEp0c) · [Download MP4](demo/foldsby-demo.mp4) ·
[English captions](demo/foldsby-demo.srt) · [Thumbnail](demo/foldsby-poster.png) ·
[YouTube title and description](demo/youtube.txt)

The public recording shows two folder renames and five bookmark moves in
a separate profile with 16 sample bookmarks. It then shows topic searches
in the address bar and side panel. The demo is silent. Enable English captions
on YouTube or load the SRT alongside the MP4.

**Listing update after 1.4.0 is published**

1. Leave any pending review or approved release intact. Wait for 1.4.0 to be public.
2. In **Store listing**, set **Global promo video** to the public URL above.
   Check the preview for any localized videos that override it.
3. Review the listing changes and submit the video update separately. Keep
   the existing extension package, screenshots and privacy answers.

## Final review before submission

1. Check the publisher account and the [existing Foldsby listing](https://chromewebstore.google.com/detail/foldsby-%C2%B7-smart-bookmarks/admlmeijmfpacbgdilicekeaeiaebool).
   Confirm the new version exceeds the last dashboard upload.
2. After approval, publish the [prepared policy](../docs/privacy.md) and
   check that the [public page](https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md)
   shows 1.4.0 while signed out.
3. Review [permission answers and data use](permissions.md), including the
   local comparison of public profile usernames. The toolbar shortcuts use
   the existing contextMenus permission. HTTP and HTTPS access stays optional.
   Verify all data categories and certifications in the publisher account.
4. Try the [reviewer instructions](reviewer-notes.txt) and
   [extended test plan](test-plan.txt) in a clean profile. No login or payment
   is required.
5. After approval, upload the extension ZIP, update the listing and inspect
   the preview. Use deferred publishing to review the release again after
   Google accepts it.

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
