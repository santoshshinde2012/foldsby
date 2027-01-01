# Foldsby in diagrams

[System](#system-overview) · [Architecture](#runtime-architecture) · [Organize](#folder-names) · [Mixed folders](#mixed-folders) · [Save](#saving-a-bookmark) · [Search](#search-context) · [Benchmark](#local-benchmark)

Follow a bookmark from Chrome’s native tree through a folder review,
then see how a folder keyword helps you find the page again.

## System overview

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="system-narrow.svg">
    <img src="system.svg" alt="Chrome supplies the bookmark tree, address bar queries in Foldsby mode and new saves. Foldsby previews folder changes, returns local matches and suggests where to file a new bookmark.">
  </picture>
</p>

[How Foldsby works](../../README.md#how-foldsby-works)

## Runtime architecture

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="runtime-narrow.svg">
    <img src="runtime.svg" alt="The service worker and React views call the same loader to build their own snapshots.">
  </picture>
</p>

[Source boundaries](../architecture.md#source-boundaries)

## Browser storage

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="storage-narrow.svg">
    <img src="storage.svg" alt="Chrome owns the tree. Solid blocks mark stores with encrypted collections. Dotted blocks mark temporary state.">
  </picture>
</p>

[Storage and recovery](../architecture.md#setup-and-storage)

## Folder names

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="evidence-narrow.svg">
    <img src="evidence.svg" alt="Two supporting pages meet the two-thirds threshold in a three-page folder. The same two votes fall short in a four-page folder.">
  </picture>
</p>

[Naming rules](../offline-engine.md#when-a-folder-name-has-enough-support)

## Mixed folders

Each block is one bookmark. Solid blocks belong to repeated topics.
Dotted blocks show the remaining pages grouped by title and URL in this
Developer folder.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="mixed-narrow.svg">
    <img src="mixed.svg" alt="The preview groups 13 bookmarks in Developer into Developer platforms (6), Code repositories (2), Developer tools &amp; exports (2) and Articles &amp; community (3).">
  </picture>
</p>

[How the two passes work](../offline-engine.md#how-mixed-folders-are-grouped)

## Approving a mixed group

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="mixed-review-narrow.svg">
    <img src="mixed-review.svg" alt="Move selected compares the chosen groups against the live tree. A stale plan stops before any write. A valid plan creates subfolders, moves only the listed bookmarks and checks the result before offering Undo.">
  </picture>
</p>

[Validation and recovery](../architecture.md#mixed-folder-review)

## Before and after grouping

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="folders-narrow.svg">
    <img src="folders.svg" alt="Links and Saved move under Visual arts. Both keep their bookmarks, and both original parents retain other pages.">
  </picture>
</p>

[Review folder paths](../folders.md#group-folders-in-chrome)

## When Chrome changes

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="grouping-narrow.svg">
    <img src="grouping.svg" alt="The first three steps are read-only. Move selected triggers a fresh check before Foldsby creates the parent and moves its children.">
  </picture>
</p>

[Approval and Undo](../architecture.md#analysis-and-review)

## Saving a bookmark

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="save-narrow.svg">
    <img src="save.svg" alt="Chrome saves first. A weak match produces no prompt. An approved move records the original position for Undo.">
  </picture>
</p>

[The save sequence](../architecture.md#how-foldsby-handles-a-save)

## Search context

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="topics-narrow.svg">
    <img src="topics.svg" alt="System Design expands to an alias and a broader topic. The sibling Design Patterns needs separate evidence.">
  </picture>
</p>

[Topics and aliases](../architecture.md#personal-topics-and-search-context)

## Address bar search

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="search-narrow.svg">
    <img src="search.svg" alt="In fb mode, select a result to check and open its saved URL, or review more matches in the side panel.">
  </picture>
</p>

[Native search and navigation](../architecture.md#native-search)

## Local benchmark

This example uses a synthetic library. Solid segments count correct predictions.
Dotted segments count misses.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="benchmark-narrow.svg">
    <img src="benchmark.svg" alt="On the same eight hidden pages in a synthetic library, site matching gets three right and the site and topic graph gets seven right.">
  </picture>
</p>

[Reproduce the benchmark](../offline-engine.md#read-the-local-benchmark)

[Back to Foldsby](../../README.md) · [Technical reference](../architecture.md) · [Edit these diagrams](../development.md#update-the-architecture-diagrams)
