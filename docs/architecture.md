# How Foldsby handles a save

Chrome owns the bookmark and its native editor. Foldsby listens for
`bookmarks.onCreated`. That event can come from the keyboard shortcut,
the star, or another writer. Pressing the shortcut on an existing bookmark
normally edits it without creating another review.

```mermaid
flowchart LR
    Chrome[Chrome bookmarks] -->|created| Worker[Service worker]
    Worker -->|tree and preferences| Rank[Folder ranking]
    Rank -->|one clear match| Session[Latest review]
    Session --> Card[In-page card]
    Session --> Library[Toolbar and library]
    Card -->|user decision| Check[Validate review]
    Library -->|user decision| Check
    Check -->|approved move| Journal[Recovery journal]
    Journal -->|recheck and move| Chrome
    Journal --> Rules[Local filing rules]
```

## Setup and storage

The worker installs its listeners synchronously. On first install it opens
the bundled [welcome view](../src/bookmarks-local/Welcome.tsx). Both the library
and worker require an explicit local agreement. Clearing that value closes any
active suggestion. A user who defers setup can return through the toolbar.

Notes, tags, page descriptions, filing rules and folder context use a common
[encrypted collection adapter](../src/lib/bookmarks/private-collections.ts).
Notes, tags and page descriptions persist in IndexedDB after migration from
`chrome.storage.local`.
The extension generates one non-extractable AES-GCM key in IndexedDB and a
fresh IV for every write. The collection name is authenticated with each
record. Concurrent first writes use a single committed key. Reads validate
storage and never substitute a new key for an unavailable one. Existing arrays
are migrated on first use under the corresponding collection lock. Encryption
does not secure an unlocked profile against someone using the extension.

## Folder organization

### From bookmarks to proposals

Opening Settings after consent starts a cancellable pass over a fixed library
snapshot. [The hook](../src/bookmarks-local/folders/useSuggestions.ts) schedules
work in chunks and stops stale runs. The
[pattern collector](../src/bookmarks-local/folders/patterns.ts) uses the
same local taxonomy and tokenizer as save suggestions. No network, page
content, browsing history, remote model or persistent analysis cache is involved.

- Only eligible web bookmarks directly in each editable folder count. The
  canonical URL identifies duplicate pages within that folder. Titles and
  hostnames supply the evidence. Personal notes and URL paths or queries
  do not supply keywords.
- A subject needs two or more distinct pages and at least two thirds support.
  A repeated two-word phrase must occur in that order in the titles. Tied
  words alone cannot replace a folder name. The collector retains candidate
  terms with at least two votes and one fifth support for later matching.
- [Vocabulary](../src/bookmarks-local/folders/vocabulary.ts) matches a
  whole folder label against local product spellings. It checks hostnames
  at domain boundaries. Overlapping title and hostname evidence is never
  added together. [Naming](../src/bookmarks-local/folders/naming.ts) handles
  version spacing and redundant words. Direct votes cannot specialize a
  generic branch that has children or would receive them.
- [Parent selection](../src/bookmarks-local/folders/structure.ts) can group
  loose leaves under a broader subject or a single existing reference folder.
  A versioned subject can move its subtree under its exact sibling, provided
  there is no conflicting subject or protected descendant. Ambiguous targets,
  competing moves and cross-root or cross-sync moves are skipped.
- [Keyword selection](../src/bookmarks-local/folders/context-suggestions.ts)
  requires at least half of eligible pages for literal terms. Confirmed
  products and topics can contribute related vocabulary. Incidental direct
  terms are suppressed on existing and proposed parents because descendants
  inherit search context. The bounded pool preserves saved keywords within
  the 300-character limit.
- [Proposal assembly](../src/bookmarks-local/folders/analysis.ts) reserves
  names at both locations. The review and draft builder both prevent a
  shortened subject label from being selected without its matching move.

### Review and approval

The review uses the same planner as manual editing. A proposed batch passes
the original bookmark evidence into the approval path, even after **Edit
first**. The coordinator rechecks consent and compares the live tree,
including bookmark IDs, titles, URLs, parents and creation dates. Reopen
Settings after a stale review to build a new proposal. Chrome can still
change during a write.

The [cleanup review](../src/bookmarks-local/folders/CleanupReview.tsx)
starts a separate scan on demand. It reads live filing destinations without
migrating legacy rules. The [policy](../src/bookmarks-local/folders/cleanup.ts)
accepts values, a localized collection label function and a cancellation
checkpoint. It emits IDs, reason codes and optional new collection names.
These proposals have no route to the edit planner or a bookmark writer.

- The [profiles](../src/bookmarks-local/folders/cleanup-signals.ts) reuse page
  classification. One ineligible direct URL excludes the folder. A folder with
  its own keywords is eligible as a destination only. Learned destinations,
  protected folders and common queue labels are excluded.
  An explicit child index keeps a branch with zero bookmarks out of the empty list.
- [Merge matching](../src/bookmarks-local/folders/cleanup-merges.ts) compares
  leaves within one parent and sync scope. It distinguishes versions, checks
  conflicting subjects and reserves both sides before considering singletons.
- [Site families](../src/bookmarks-local/folders/cleanup-groups.ts) reserve
  related product folders only when their labels and hosts agree.
- [Signal extraction](../src/bookmarks-local/folders/single-signals.ts) keeps
  bounded token sets for the title, hostname and path. It omits query strings,
  fragments, sensitive routes and likely identifiers. Canonical URLs are
  compared only in memory. Repeated tracking copies give one vote per folder.
- [Context matching](../src/bookmarks-local/folders/single-context.ts) indexes
  direct keywords, folder labels and recurring words within the same parent
  and sync scope. It also checks the direct parent. It skips large candidate
  buckets, near ties and duplicate placements. Unmatched sources can still use
  [site and subject ranking](../src/bookmarks-local/folders/cleanup-singles.ts).
- [Topic groups](../src/bookmarks-local/folders/single-groups.ts) consider
  unassigned site-named and generic folders. A group needs independent sites.
  Specific subjects precede broader ones from the filing hierarchy. Only
  built-in names can be proposed. The review shows evidence types and related
  subjects without persisting the analysis or displaying raw path tokens.

- [Topic review](../src/bookmarks-local/folders/semantic-review.ts) considers
  only eligible singletons left after placement. The review type carries a
  source ID, reason, clues and an optional label. There is no edit target.
  Recognized subjects and [activity clues](../src/bookmarks-local/folders/semantic-anchors.ts)
  can identify specific uses of otherwise ambiguous words.
- The [concept index](../src/bookmarks-local/folders/concept-space.ts) builds
  sparse TF-IDF vectors from bundled categories and vocabulary. It ranks them
  by cosine similarity. Repeating a term across a title and URL gives it
  only one vote. A matching folder name or parent keyword can reinforce a
  page clue. Weak scores and close races do not qualify as word matches.
- [Local associations](../src/bookmarks-local/folders/semantic-neighbors.ts)
  require two shared terms recurring on at least two distinct pages in a
  sibling folder with a recognized label in the same sync scope. The index
  excludes the source URL, ignores site names and caps common-word lookups.
  Conflicting matches can leave a page unclassified. The index is discarded
  after the review. No external model, training service or page fetch is used.

The [folder editor](../src/bookmarks-local/folders/FolderEditor.tsx) works on
drafts. The [planner](../src/bookmarks-local/folders/refactor-plan.ts)
checks a snapshot and computes new paths for edited folders and descendants.
The [Chrome adapter](../src/bookmarks-local/folders/refactor.ts) validates the
live tree and captures inverse operations with the original sibling indexes.
The [batch coordinator](../src/bookmarks-local/folders/changes.ts) serializes
approval with save decisions, carries unambiguous learned destinations across
renames and drops affected ambiguous rules. It attempts compensating writes
on failure and reports incomplete rollback. Chrome provides no transaction
over a sequence of native writes. The folder receipt is in memory only and
does not survive closing the dialog or an interrupted browser session.

[Folder context](../src/lib/bookmarks/folder-context.ts) uses stable native
IDs. The parent-first projection computes inherited keywords once per tree
refresh. Search scores these separately from personal notes. Keywords do not
change the behavior of the notes filter or the native save ranker.

## Ranking

[The ranker](../src/bookmarks-local/suggestions/rank.ts) takes a bookmark,
a tree snapshot and learned rules. It has no storage or UI dependencies.
The same decision feeds the save popup, the in-page card, and filing review.

1. Resolve the most relevant learned preference. A saved folder name must
   still identify one writable destination in the same sync scope.
2. Count distinct pages from the same site or sharing a subject. Tracking
   variants count once. A page copied into competing folders casts no vote.
   Historical evidence needs at least two supporting pages and a majority.
3. If that vote abstains, score each folder as a document: BM25 over titles,
   host labels, URL paths, tags, notes, opt-in page descriptions, the folder
   name, and folder keywords, plus site, path, topic, and keyword features.
   A site that appears in only one established folder can still count.
4. If history has no answer, try the bundled topic vocabulary and matching
   words from folder names. Suppress ties, weak margins, and suggestions to
   stay in the current folder.

The reason displayed by all three views comes from the same decision.
Titles and addresses are data. Foldsby never downloads the bookmarked page
to classify it. Nearby tabs are unused because that would need a broader
tabs permission. See [suggestion ranking](suggestion-ranking.md).

## Event lifetime and UI

[The service worker](../src/bookmarks-local/worker.ts) registers listeners
synchronously. It ignores imports, ineligible URLs and managed entries.
A newer save supersedes an older one. Session storage preserves the latest
review across worker sleeps. Edits refresh or invalidate it.

After a short delay, [the page adapter](../src/bookmarks-local/suggestions/page-review.ts)
checks the active tab and saved URL before injecting a temporary view into
the top frame. The isolated script renders a closed shadow root with
packaged styles and text. It leaves focus alone. Chrome can close its native
editor when the user clicks the page, including the card.

The worker checks the port token, extension ID, tab, frame, document and
URL. A strict schema validates every action. The worker resolves the selected
folder ID against its own snapshot. Notes, learned rules and Undo records
stay out of the page. Restricted sites retain toolbar and library review.

## Approval and learning

[Approval policy](../src/bookmarks-local/suggestions/approval.ts) depends
on a small interface for reading the current review, checking the preference,
learning a choice, moving and clearing. [The adapter](../src/bookmarks-local/suggestions/decide.ts)
binds those operations under a Web Lock. This keeps the same policy testable
with in-memory operations and prevents simultaneous approvals across views.

A native folder correction within two minutes can teach one preference.
Chrome does not identify the writer. A move made by sync or another extension
can also count. The worker consumes the review once and suppresses the
extension’s own move and Undo events. Turning off suggestions also stops
this learning path.

## Recovery and limits

[The move adapter](../src/bookmarks-local/moves.ts) checks paths, identities,
writability and sync scope. [The recovery engine](../src/lib/bookmarks/tidy.ts)
records original position and learning changes before applying them. Undo
uses the exact journal reviewed by the user. A later change to a rule or
bookmark cannot be silently replaced by an earlier snapshot.

Chrome offers no transaction spanning native bookmarks and extension
storage. If a write fails, the journal can remain available for review.
An interrupted move must be resolved in the library. A later card can
replace a completed move’s Undo only with explicit approval.

## Testing

- `pnpm check` runs type checking, lint, unit tests, formatting and the build.
  The build rejects network and model API references in emitted JavaScript.
- `pnpm e2e` loads the build in disposable Chromium profiles. Requests are
  observed and blocked. A positive control verifies that the observers work.
  Fixture documents are fulfilled locally. The suite tests Chrome bookmark
  events, focus, real clicks, keyboard selection, storage and recovery.
- To check the browser's own UI, follow [the native shortcut test](native-test.md).
