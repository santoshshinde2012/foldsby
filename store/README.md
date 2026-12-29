# Foldsby · Chrome Web Store review

Open **start.html** in the extracted review kit to inspect the listing,
copy localized text, preview images and check the privacy answers. The kit
runs offline. Only **foldsby-1.2.0.zip** belongs in the package upload field.
Keep the larger store kit for reference.

## Listing fields

| Field                 | Prepared value                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Name                  | Foldsby · Smart Bookmarks                                                                                     |
| Summary               | Find bookmarks and get folder suggestions as you save. Foldsby learns your choices locally and works offline. |
| Package               | Extension · Manifest V3 · 1.2.0 · Chrome 116 or later                                                         |
| Suggested category    | Workflow & Planning                                                                                           |
| Language              | English default, [16 localized descriptions](descriptions/)                                                   |
| Detailed description  | [English listing](descriptions/en.txt)                                                                        |
| Release notes         | [Changes in 1.2.0](whats-new.txt)                                                                             |
| Homepage              | <https://github.com/santoshshinde2012/foldsby>                                                                |
| Support               | <https://github.com/santoshshinde2012/foldsby/issues>                                                         |
| Privacy policy        | <https://github.com/santoshshinde2012/foldsby/blob/main/docs/privacy.md>                                      |
| Proposed distribution | Free, public, all publisher-approved regions, no in-app purchases                                             |
| Optional fields       | Leave video, analytics ID and verified site blank unless the publisher supplies them                          |

The name and summary come from the extension. Each language has a matching
plain-text description. The five screenshots form one global set in English.
All screenshots come from disposable Chromium profiles with sample data.

## Global screenshots in upload order

| File                                                      | What it demonstrates                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [01 · Save](screenshots/01-save.png)                      | The native Ctrl+D editor stays open beside the suggestion to move a page to Travel.  |
| [02 · Folder context](screenshots/02-folder-context.png)  | Add “weekend routes” to Travel.                                                      |
| [03 · Search](screenshots/03-search.png)                  | The same query finds six pages in Travel and Italy, including personal notes.        |
| [04 · Local analysis](screenshots/04-folder-analysis.png) | Compare predictions on eight held-out bookmarks in a 52-page sample.                 |
| [05 · Folder review](screenshots/05-folder-review.png)    | Inspect the two original paths and proposed paths under Visual arts before deciding. |

These are full-bleed 1280 × 800 RGB PNGs. The example scores describe
only this sample. They do not predict the accuracy of a user's save
suggestions. The [128 × 128 icon](../icons/icon-128.png) is packaged.
Use the text-free [small tile](promos/small.png) (440 × 280) and
[marquee](promos/marquee.png) (1400 × 560) in the promotional fields.

## Final publisher review

1. Approve the [privacy policy](../docs/privacy.md). Publish the approved
   text at the URL above and check the version while signed out. The
   release kit does not change the public page.
2. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole),
   confirm the publisher, contact details and any required verification.
   Open the existing Foldsby item if there is one. Check that this version
   exceeds its last uploaded version. Create a new item only for a first listing.
3. After approval, upload the extension ZIP. Check the title, summary and
   minimum Chrome version. Paste the descriptions, select a category, add
   the images, and verify all three public links.
4. Review the [permission answers and data use](permissions.md). The
   extension uses no remote code. Check the dashboard definitions and
   certify only statements you can verify for the publisher.
5. Review the proposed price, regions and visibility. Use the
   [short reviewer note](reviewer-notes.txt) where supported. No login
   or payment is required. The [extended test plan](test-plan.txt)
   uses a disposable profile and is for internal verification.
6. Check the dashboard preview before submitting for review. Choose
   deferred publishing if you want a separate publication decision.

## Rebuild from source

Run `pnpm check`, the [native save check](https://github.com/santoshshinde2012/foldsby/blob/main/docs/native-test.md)
and `pnpm e2e`. Run `python3 scripts/package-store.py` with Python 3.10 or
later in the repository to generate the two ZIPs. After extracting the
review kit, run `shasum -a 256 -c SHA256SUMS.txt` from its root to verify
the package and all review materials.

Google’s documentation covers the [listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing),
[images](https://developer.chrome.com/docs/webstore/images),
[privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy),
[local data handling](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
[distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)
and [updates](https://developer.chrome.com/docs/webstore/update).
