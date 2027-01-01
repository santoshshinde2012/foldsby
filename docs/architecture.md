# Foldsby architecture

[All diagrams](diagrams/README.md) · [Storage](#setup-and-storage) · [Topics](#personal-topics-and-search-context) · [Folders](#folder-organization) · [Save](#how-foldsby-handles-a-save) · [Search](#native-search) · [Recovery](#recovery-and-limits)

Foldsby runs inside one Chrome profile. The service worker handles browser
events. The library and side panel let you search, review proposals and
approve changes. Each can build a local view of the same bookmark tree
without a server or a background process that has to stay awake.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/runtime-narrow.svg">
    <img src="diagrams/runtime.svg" alt="Chrome’s bookmark tree and private data feed loadLibrary(). The worker uses the resulting snapshot for save ranking and address bar search. React views use it for name and group previews and library search.">
  </picture>
</p>

The arrows show data flow. Both entry points call the same loader, and
each owns its in-memory snapshot. The loader joins records by bookmark
and folder ID, checks saved URLs and adds inherited keywords before search.

## Source boundaries

The worker, library and settings screen have different lifecycles. The
[worker](../src/bookmarks-local/worker.ts) registers events synchronously
and uses the [snapshot loader](../src/bookmarks-local/library-data.ts)
without importing React. The [library hooks](../src/bookmarks-local/useLibrary.ts)
subscribe to changes and discard outdated reads. The
[deletion monitor](../src/bookmarks-local/deletion-availability.ts)
exposes the availability of Undo through a read and subscribe interface.
Its tests supply the same interface without Chrome.

The [cleanup coordinator](../src/bookmarks-local/folders/useCleanupReview.ts)
loads learned names, schedules the scan and handles apply and recovery.
[Review selection](../src/bookmarks-local/folders/cleanup-buckets.ts) derives
the visible rows, eligible selections and affected counts from values alone.
Views pass selected suggestions to the coordinator. The planner builds
operations and the apply adapter rechecks live state before writing.

[Dependency tests](../tests/boundaries.test.ts) resolve TypeScript imports,
re-exports and literal dynamic imports. They check layer direction, look for
runtime cycles and follow dependencies from the worker and decision modules.
Language and message lookup stays in the [locale adapter](../src/i18n/runtime.ts).
These checks cover module dependencies. Behavior tests separately exercise
approval, cancellation, failed writes and recovery.

## Setup and storage

The worker installs its listeners synchronously. On first install it opens
the bundled [welcome view](../src/bookmarks-local/Welcome.tsx). Both the library
and worker require an explicit local agreement. Clearing that value closes any
active suggestion. A user who defers setup can return through the toolbar.

Chrome owns the native tree. The solid blocks below mark the two stores
that hold encrypted collections. Dotted blocks mark temporary data.
A session record can survive a worker restart, while a search index can
be rebuilt from the next snapshot.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/storage-narrow.svg">
    <img src="diagrams/storage.svg" alt="Chrome stores the bookmark tree. Local storage holds rules, topics and folder keywords. IndexedDB holds notes, tags and metadata. Session storage holds recent saves and Undo records. Search indexes and graphs live in memory.">
  </picture>
</p>

The [collection adapter](../src/lib/bookmarks/private-collections.ts) encrypts
each collection with AES-GCM, a fresh IV and the collection name as
authenticated data. Concurrent writers share one non-extractable key in
IndexedDB. Rules, topics and folder keywords live in `chrome.storage.local`. Notes,
tags and page descriptions live in IndexedDB. A successful read of a missing
IndexedDB key permits a legacy lookup. A read error stops the edit. Migration
validates plaintext arrays or decrypts and validates older envelopes before
committing the IndexedDB copy and removing the old value.

### Export and restore

[Backup files](../src/lib/bookmarks/backup.ts) contain the six collections
as plain JSON. The library limits imports and exports to 25,000,000 bytes.
After confirmation, the importer validates the document before and after
[matching native IDs](../src/lib/bookmarks/backup-remap.ts). It checks a
bookmark ID against its URL and a folder ID against its saved path when
available. Fallbacks require unique matches. Ambiguous destinations, missing
context folders and invalid rows stop the restore before replacement.
After deletion Undo, a backup may contain the original and recreated IDs.
If the backup already identifies a live owner of that URL, rows for a missing
ID remain inactive. Non-live notes export as paused.

All six collection locks cover replacement. Older v1 backups omit the topic
catalog. In that case the importer preserves the existing encrypted value. An
explicit empty array clears the catalog. The adapter stages encrypted values,
writes the supplied local collections together and commits the other
three in one strict IndexedDB transaction. If that transaction fails, it
restores the previous raw local values. This allows an explicit restore
when existing ciphertext is unreadable. The stores have no shared transaction.
A browser interruption between commits or a failed rollback can leave a
partial restore.

## Personal topics and search context

The [catalog](../src/lib/bookmarks/topic-catalog.ts) validates 128 or fewer
topics with unique names and aliases. Each node may have one broader topic.
Parent references resolve after validation, so order is immaterial. Cycles
and missing parents are rejected. The [editor](../src/bookmarks-local/folders/topic-drafts.ts)
repoints children on rename or deletion. The [store](../src/lib/bookmarks/topic-store.ts)
compares the reviewed catalog under a Web Lock before saving. Tags and
folder context stay readable without the catalog.

[Topic discovery](../src/bookmarks-local/auto-topics.ts) runs on request. It
prunes a [bundled vocabulary](../src/bookmarks-local/topic-vocabulary.ts)
using eligible public web bookmarks, including tags and folder paths. A
custom folder name needs supporting titles on at least two distinct hosts.
Notes, page descriptions, inherited keywords and earlier inferred labels
cannot seed new topics. Saved labels take precedence. Each candidate must
fit with all its required ancestors inside the catalog limit.

[Software design phrases](../src/lib/bookmarks/software-design.ts) distinguish
System Design and Design Patterns. Their aliases, System architecture and
Design pattern, can also supply title evidence. Matching a qualified phrase
does not cast a second vote for the bundled visual Design topic. A separate
Design reference can still match. Saved personal names and aliases keep
priority when the discovery pass runs.

The [review](../src/bookmarks-local/folders/topic-review.ts) recomputes
coverage from the selected subset against the original snapshot, including
its private search fields. This avoids double-counting shared ancestors or
continuing to count deselected branches. Saving uses the existing revision
check and encrypted topic store.

The library and address bar share one [snapshot](../src/bookmarks-local/library-data.ts).
A [phrase index](../src/lib/bookmarks/topic-index.ts) uses three evidence sets.

- Sanitized title, hostname and user tags provide evidence for folder suggestions.
- Link evidence adds notes, saved metadata and path segments. These can improve retrieval and related results.
- Search adds the folder path and inherited keywords, then expands matches
  to ancestors and their aliases. A parent match never expands down to sibling
  branches. Generated aliases are never used as input to a second match.

For example, suppose a folder has the keyword **System Design** and your
catalog includes the software design topics. **A guide to load balancing**
inherits that keyword. You can also find it by the alias **System architecture**
and the parent **Software design**. The dotted sibling **Design Patterns**
needs evidence of its own.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/topics-narrow.svg">
    <img src="diagrams/topics.svg" alt="The folder keyword System Design adds its own name, its alias System architecture and its parent Software design to the search terms for A guide to load balancing. Design Patterns is a sibling and stays separate.">
  </picture>
</p>

[Built-in subject matching](../src/bookmarks-local/link-context.ts) adds a small
set of known keywords when an eligible bookmark has reliable title or host
evidence and no direct personal match. [Search hints](../src/bookmarks-local/search-hints.ts)
add fallback terms using the concept index and page role rules. A shop
homepage needs a two-part title corroborated by its root domain.

[Resource hints](../src/bookmarks-local/resource-hints.ts) use a fixed
allowlist of Chrome tool hosts and coarse resource types. Eligible IPv4
links can additionally match a short, plain title ending in a known
application role. Private network ranges get only a broad type. Generated
terms come from constants. No address, port, path, query or free-form title
text becomes a generated label. These hints never supply candidates for
personal topics, tags or folder naming. Ambiguous evidence can stay unclassified.
All projections are ephemeral. Search checks the extra labels after literal
and context hits. Quoted phrases must match one field or label. Topic labels
do not populate the typo dictionary, change BM25 frequencies or broaden
`collection:` filters.

## Folder organization

[Folder names](offline-engine.md#when-a-folder-name-has-enough-support) · [Mixed folders](#mixed-folder-review) · [Group preview](folders.md#group-folders-in-chrome) · [Approval steps](#analysis-and-review) · [Benchmark](#local-prediction-benchmark) · [Cleanup](#cleanup-and-recovery)

### From bookmarks to proposals

Opening **Review folder names** or Settings after consent starts a cancellable pass over a fixed library
snapshot. [The hook](../src/bookmarks-local/folders/useSuggestions.ts) schedules
work in chunks and stops stale runs. The
[pattern collector](../src/bookmarks-local/folders/patterns.ts) uses the
same local taxonomy and tokenizer as save suggestions. No network, page
content, browsing history, remote model or persistent analysis cache is involved.

- Each eligible page votes once in its direct folder. The canonical URL
  identifies tracking copies. Titles and hostnames supply the evidence.
  Personal topics can also use explicit tags. Notes, inherited terms, page
  metadata and URL paths do not vote for a name.
- [Content-based names](../src/bookmarks-local/folders/content-names.ts)
  reuse these classifications to evaluate broad labels. The separate
  parent pass works from the deepest folders up. It intersects subjects
  supported by at least two thirds of each child and the direct pages,
  counting a URL once across the subtree. A proposal needs two distinct
  pages in at least two groups and a unique most specific subject.
  Empty or unsupported children, managed nodes, sync boundaries and
  pending moves can rule out the parent. This pass uses public title and
  host signals only. It never supplies new keywords or moves.
- [Mixed names](../src/bookmarks-local/folders/mixed-names.ts) evaluate a
  fallback for broad folders using [the built-in topic graph](../src/bookmarks-local/folders/mixed-subjects.ts).
  Only sanitized title and host matches count. Independent branch votes
  guard against a large child dominating a parent. Two supported subjects
  can also name a mixed leaf. Neither policy applies a move.
- A unique personal topic with the same two-page, two-thirds majority can name
  a generic leaf, refine a broad label or replace a matching topic alias.
  A suggested move needs a unique editable sibling matching the broader
  topic or its alias. The review starts these edits unchecked.
  Compatibility lookalikes in different catalog names remain separate.
- After reading the Chrome tree, [the batch writer](../src/bookmarks-local/folders/changes.ts)
  locks tags and then topics, checks the reviewed evidence again and retains
  the locks through the write. A keyword update takes the context lock first,
  in the same order as backup restore. If evidence changes between a folder
  edit and a keyword update, the batch attempts to roll back the earlier edit
  and reports any incomplete rollback.
- Replacing a generic name requires two or more distinct pages and at least two thirds support.
  A repeated two-word phrase must occur in that order in the titles. Tied
  words alone cannot replace a folder name. The collector retains candidate
  terms with at least two votes and one fifth support for later matching.
- [Vocabulary](../src/bookmarks-local/folders/vocabulary.ts) matches a
  whole folder label against local product spellings. It checks hostnames
  at domain boundaries. Overlapping title and hostname evidence is never
  added together. [Naming](../src/bookmarks-local/folders/naming.ts) handles
  version spacing and redundant words. Direct votes cannot specialize a
  generic branch that has children or would receive them.
- [Brand expansion](../src/bookmarks-local/folders/brand-folders.ts)
  checks a short uppercase name against an exact brand and sector on one
  landing page. It excludes ambiguous labels, account paths, competing
  titles, learned destinations, existing keywords and managed nodes.
  Only curated terms can be added. Name and keyword suggestions start
  unchecked. Applying either rechecks protected paths under the operation
  lock alongside the usual tree and evidence checks.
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

The selection screen builds drafts without writing them. **Review changes**
shows every selected path and keyword, even beyond the first 40 suggestion
cards. Renames and moves count edited folder IDs. A descendant whose path
changes through its parent contributes no extra edit. **Apply selected**
uses the same planner as manual editing. A proposed batch passes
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
Scanning does not write to the bookmark tree. Structural suggestions pass
through the cleanup planner. **Suggested topics** uses a separate opt-in
keyword preview in the folder editor.

- The [profiles](../src/bookmarks-local/folders/cleanup-signals.ts) reuse page
  classification. One ineligible direct URL excludes a folder from these
  profiles. A folder with its own keywords is eligible as a destination only.
  Learned destinations, protected folders and common queue labels are excluded.
  An explicit child index keeps a branch with zero bookmarks out of the empty list.
- [Merge matching](../src/bookmarks-local/folders/cleanup-merges.ts) compares
  leaves within one parent and sync scope. It distinguishes versions, checks
  conflicting subjects and reserves both sides before considering singletons.
- [Mixed branches](../src/bookmarks-local/folders/mixed-branches.ts) check
  existing leaf names against their pages before suggesting a shared
  parent. [Mixed folder review](#mixed-folder-review) separately handles
  individual bookmarks saved directly in a broad folder.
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
  A small set of activities can support groups across sites. The shortcut
  rule requires a matching folder name, site label, short title and bare
  homepage URL. A query, fragment or deep link disqualifies it.
- [Complementary subjects](../src/bookmarks-local/folders/complementary-groups.ts)
  get a final pass after specific, broader and independently supported collections. Two different
  subjects from a fixed group and independent sites must agree in one
  parent and sync scope. An existing collection, reserved destination or
  ambiguous page cannot supply the missing evidence. A hosting environment
  requires the exact site label on the folder. Redacted routes supply no
  evidence. Only a known service independently confirmed by a matching site
  label can qualify on a redacted route. Deployment hints alone cannot
  identify what a project does. The planner can only wrap these siblings
  in a new collection, leaving the individual pages in place.

- A repeated, approved activity such as cloud storage can form a collection
  when separate sites corroborate the topic. A sibling with a matching
  label can join a planned subject group within the same parent and sync
  scope. Only unplaced candidates participate. An ambiguous destination,
  duplicate page or crowded index stays out. A short custom label must
  agree with the saved title or host, and the subject must have a second
  independent clue. This additional path can wrap a folder intact. It
  cannot authorize moving its page. Both subject and product collections
  check ancestor protections and learned names during the scan and again
  before applying a reviewed batch.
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

- [Topic keywords](../src/bookmarks-local/folders/topic-keywords.ts) takes
  eligible fixed labels and compact aliases into an unchecked preview.
  Inherited and direct keywords, learned destinations and managed paths are
  protected. Hosting hints, neighbor-only matches and unresolved topics have
  no checkbox. The batch coordinator checks the reviewed pages, current
  path, saved context and learned rules under the existing locks before
  writing folder context. The native cleanup planner ignores topic rows.
- [Smart collections](../src/bookmarks-local/folders/smart-collections.ts)
  partition leftover keyword drafts by sync scope and a bundled topic
  family. A family needs two independent site suffixes. Canonical copies
  among the candidates do not count. The review only passes checked
  groups to the context editor. Switching tabs, filtering and refreshing
  the snapshot clear approval. Large groups must be fully displayed
  before they can be selected.
- [Collection search](../src/lib/bookmarks/search.ts) recognizes an explicit
  `collection:` prefix. It compares each native ancestor name and delimited
  context phrase as a whole, ignoring case, Unicode composition and
  repeated whitespace. The manager retains the original path components
  because a folder name can contain the display separator.
  Ordinary queries still use the existing relevance scoring. There is no
  second saved membership list to update when a context changes.
- [Keyword evidence](../src/bookmarks-local/suggestions/keyword-evidence.ts)
  is shared by the save ranker, bulk filing and one-page cleanup. Each
  delimited phrase needs all its tokens. Older space-separated lists
  and separate inherited lines retain their own interpretation. A single
  keyword alone cannot justify retiring a folder into another one-page
  folder with a different subject.

#### Mixed folder review

[Direct page groups](../src/bookmarks-local/folders/mixed-groups.ts) use
the built-in vocabulary to reserve repeated subjects first. The
[developer resource pass](../src/bookmarks-local/folders/developer-groups.ts)
examines only unmatched pages in [eligible folders](offline-engine.md#how-mixed-folders-are-grouped).
It returns fixed group names and page IDs. It has no vote in a parent
rename and cannot expand eligibility for save suggestions.

[MixedReview](../src/bookmarks-local/folders/MixedReview.tsx) starts with
no groups selected. Users must reveal every bookmark in a group before
selecting it. **Review changes** shows only the chosen groups. The plan
can create child folders and move bookmarks inside the same parent.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/mixed-review-narrow.svg">
    <img src="diagrams/mixed-review.svg" alt="Move selected compares the chosen groups against the live tree. A stale plan stops before any write. A valid plan creates subfolders, moves only the listed bookmarks and checks the result before offering Undo.">
  </picture>
</p>

After **Move selected**, the [writer](../src/bookmarks-local/folders/cleanup-apply.ts)
rereads Chrome, local context and learned names under the extension’s
write lock. It rebuilds the groups and rejects stale, incomplete or
duplicate selections before creating a folder. Chrome can still change
during the batch. The writer checks both the source and destination
before each move and after the last move. On failure it attempts to
reverse completed work and keeps a recovery receipt if reversal fails.
A successful receipt records the original positions for **Undo**.

### Native folder collections

[Topic families](../src/bookmarks-local/folders/collection-topics.ts) supply
the shared vocabulary. The [native planner](../src/bookmarks-local/folders/native-collections.ts)
checks groups of eligible singletons from independent public sites. It
discards search drafts when building native proposals. The two review
panels have separate selections and separate confirmation actions.

The planner compares ancestor IDs. Within a root, it uses the deepest
common ancestor. Across the bookmarks bar and Other bookmarks it minimizes
crossings, favoring Other bookmarks on ties. The entire group must share
a sync scope. The plan rejects a name collision, protected path, duplicate
page or non-leaf member. A child moving under a new parent in the same
branch leaves a replacement behind. For other moves, the child retention
check considers all outgoing folders together and never depends on
another proposal being selected.

#### Analysis and review

The [analysis pass](../src/bookmarks-local/folders/collection-analysis.ts)
uses one Settings snapshot. **Analysis** counts all bookmarks and non-root
folders. The empty and one-bookmark counts cover leaf folders only.
**Analysis time (ms)** measures elapsed time with `performance.now()` from
the start of cleanup through grouping, ranking, the benchmark and counting.
It includes time yielded to the browser. Loading the tree and learned names,
rendering the review and writing approved changes fall outside that interval.

The [collection graph](../src/bookmarks-local/folders/collection-graph.ts)
links each proposed group to its folders, pages, sites and topics. It builds
a sparse TF-IDF vector per page from its topic and distinct filtered title
and path words. Each feature counts once per proposed parent in the same
sync scope when estimating its rarity. A running sum of unit vectors gives
the mean pairwise cosine similarity without storing every pair. Groups
with fewer moves between roots come first, followed by higher similarity
and then more distinct site suffixes. Sites count separately from
similarity. Ranking can reorder validated groups only.

The [guided review](../src/bookmarks-local/folders/NativeCollections.tsx)
starts with nothing selected. When proposals exist, **Next** opens **Choose
groups**. Each group shows its site, topic and root-crossing counts. Users
must reveal all members before choosing a group. **Review changes** shows
the selected paths and totals. Only **Move selected** submits the batch.
**Done** offers **Undo** or **Keep changes**.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/grouping-narrow.svg">
    <img src="diagrams/grouping.svg" alt="Analysis, group selection and preview leave Chrome unchanged. Move selected triggers validation before Foldsby creates a parent and moves the approved folders.">
  </picture>
</p>

A native batch contains only marked parent creations and moves of the
listed folders. The apply coordinator revalidates the plan under the
existing locks, then checks live membership, path and page evidence
before each move. Chrome provides separate asynchronous writes. If a
step fails, the session receipt supports reverse-order rollback and
recovery. Undo restores the original folder positions, then removes the
empty parents created by the batch.

#### Local prediction benchmark

The [benchmark](../src/bookmarks-local/folders/folder-prediction.ts) measures
how often two methods recover existing placements. It cannot assess the
quality of proposed groups or approve an edit.

1. Exclude protected paths, including learned destinations and ancestors
   with keywords or learned names. Skip private or unsupported addresses,
   sensitive paths, managed items and every copy of a repeated canonical
   URL. Each sync scope needs at least two eligible folders with three or
   more distinct direct pages each.
2. Hold out each folder’s newest eligible page, breaking date ties by
   native ID. Fit both methods on up to 32 earlier pages per folder.
   The graph uses hostname, topic and distinct title and path terms.
   Only training pages contribute to feature counts and folder centroids.
   Folder names and saved annotations supply no features.
3. Learn filtered hostname terms of at least three characters. A term
   shared by multiple hosts is a separate feature. A term seen on a
   single host duplicates the exact site, so it only acts as an alias
   after two or more training examples. An unseen host can borrow one
   site match when all matching aliases agree. This is a text clue for
   ranking and never establishes site identity or grants permissions.
4. Sum each feature’s page weights per folder, then weight by
   `1 + ln((1 + folder count) / (1 + folders with feature))`. The
   [same weighting](../src/bookmarks-local/folders/folder-frequency.ts)
   applies to proposed groups in the separate review ranking. Repeated
   examples in one folder keep their influence without increasing the
   number of folders that share the feature.
5. Rank weighted centroids by cosine similarity, omitting the common
   query normalization. Add the strongest qualifying path from the
   [semantic graph](../src/bookmarks-local/folders/prediction-graph.ts)
   for each folder. Multiply its weight by the same inverse folder
   frequency and the fraction of training pages supporting that path.
   Both indexes drop features present on every training page or in more
   than 128 folders. At least two examples and half the folder must
   support a semantic path.

   | Graph path       | Weight | Required evidence                                                                                                                     |
   | ---------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------- |
   | Resource type    |   0.75 | Distinct hostnames share a type such as video or reference. Without a direct match to this folder, every page must support that type. |
   | Specialist topic |    1.5 | All pages and the query share the subject, a title term and a path term absent from their titles.                                     |
   | Parent topic     |   0.25 | Two distinct child topics point to the parent and there are no direct candidates in the scope.                                        |

   Resource types come from the strongest matching sets of bundled
   terms. Each term counts once across the title, hostname and path.
   Tied sets remain eligible, but overlapping paths never add up.

6. The site baseline chooses the folder with the most training pages on
   the exact normalized hostname. Both methods test the same pages. Ties
   and missing evidence count as misses. These scores cannot approve a
   change or affect the save card.

#### Why the graph lives in memory

The [Chrome bookmark API](https://developer.chrome.com/docs/extensions/reference/api/bookmarks)
already supplies the native tree and stable IDs. Sparse maps support a
cancellable pass over that snapshot. Discarding them avoids keeping another
copy in sync after edits. A bundled SQLite Wasm implementation is feasible
with changes to the [extension policy](../vite.config.ts). It would require
enabling Wasm under [Chrome CSP](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy).
A persistent index would also require choosing a backend for
[SQLite browser storage](https://sqlite.org/wasm/doc/trunk/persistence.md)
and deciding when to invalidate and delete derived data. Foldsby rebuilds
the graph for each review and discards the fitted model.

### Cleanup and recovery

Cleanup starts with nothing selected. Changing the group or filter clears
selection and any pending confirmation. Only checked rows in the displayed
results reach the [planner](../src/bookmarks-local/folders/cleanup-plan.ts).
[Child retention](../src/bookmarks-local/folders/retain-children.ts)
keeps a child under each affected user folder, with a populated branch
when the parent previously had bookmarks. It ignores incoming moves so
that deselecting another suggestion cannot break the guarantee. Cleanup
checks the selected plan and compares live siblings before nested removal.

The preview lists paths, affected bookmarks and folders to remove. Removing
any folder takes a second confirmation, including a source emptied by a merge
or bookmark move. Creating a collection instead moves the source folders
under a new parent.

[Apply](../src/bookmarks-local/folders/cleanup-apply.ts) rechecks consent, the
tree, keywords and protected destinations under the save and operation locks.
It refuses to remove a folder needed for a pending deletion recovery. It
checks that each folder is empty immediately before removal. On failure it
tries to reverse completed steps. A token identifies one session receipt
across Settings views. **Keep changes** discards that receipt. **Undo**
[checks identities and destinations](../src/bookmarks-local/folders/cleanup-undo.ts)
before recreating folders, restoring positions and removing newly created
empty parents. Chrome assigns new IDs to recreated folders. Later changes can
block recovery.

### Manual edits and folder suggestions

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
refresh. Search scores these separately from personal notes. Keywords also
inform ranking and leave the notes filter unchanged.

## Ranking

[The ranker](../src/bookmarks-local/suggestions/rank.ts) takes a bookmark,
a tree snapshot and learned rules. It has no storage or UI dependencies.
The save popup and in-page card share the same decision.

1. Resolve the most relevant learned preference. A saved folder name must
   still identify one writable destination in the same sync scope.
2. Count distinct pages from the same site or sharing a subject. Tracking
   variants count once. A page copied into competing folders casts no vote.
   Historical evidence needs at least two supporting pages and a majority.
3. Score each folder using BM25 over titles, host labels, URL paths, tags,
   notes, opt-in page descriptions, the folder name and folder keywords.
   Site, path and topic matches also contribute to the score. A site that
   appears in only one established folder can still count.
4. If history has no answer, try the bundled topic vocabulary and matching
   words from folder names. Suppress ties, weak margins, and suggestions to
   stay in the current folder.

[Filing review](../src/bookmarks-local/suggestions/filing.ts) builds a bounded
index per permanent root. It shares the preference, vote and name policies
and checks unique keyword matches. The current query limits which bookmarks
are reviewed. The full snapshot supplies evidence, excluding the page under
review and conflicting copies.

Filing evaluates the whole source before filtering the displayed moves. If
every bookmark in a leaf could leave, it keeps the best match to the source
name, including ties. A descendant bookmark also keeps a branch populated.
Empty subfolders do not count. A partial scan with insufficient evidence
withholds moves from that branch. The write path checks the live tree again
under the operation lock before accepting a filing proposal. Permanent save
roots are exempt. A manual move shows the affected paths. Bulk approval
also checks the target, bookmark identities and confirmed paths against a
new snapshot. The lock serializes Foldsby operations. Chrome can still
change the tree between a final check and a native write.

Titles and addresses are data. Foldsby never downloads the bookmarked page
to classify it. Nearby tabs are unused because that would need a broader
tabs permission. See [suggestion ranking](suggestion-ranking.md).

## Event lifetime and UI

[The service worker](../src/bookmarks-local/worker.ts) registers listeners
synchronously. It ignores imports, ineligible URLs and managed entries.
A newer save supersedes an older one. Session storage preserves the latest
review across worker sleeps. Edits refresh or invalidate it. A single
account-backed save is eligible. Eight page creations in a one-second
window clear the pending suggestion once and suppress further cards
until the burst ends.

### How Foldsby handles a save

Chrome owns the native editor. The star, the keyboard shortcut or another
writer can trigger `bookmarks.onCreated`. Editing an existing bookmark
usually produces no new save event.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/save-narrow.svg">
    <img src="diagrams/save.svg" alt="After Chrome creates the bookmark, weak evidence produces no prompt. A clear alternative produces a suggestion. Approval starts validation. Foldsby records the original position, moves the bookmark through Chrome and offers Undo.">
  </picture>
</p>

Foldsby stays quiet if the evidence is weak, the top folders tie or the
best folder already contains the page.

The toolbar, library and optional in-page card share one review. Dismissing
it leaves the bookmark in place. After approval, Foldsby rechecks the
destination and saves a [recovery record](#recovery-and-limits) before
moving the bookmark. A successful move can teach a [filing rule](#approval-and-learning).

### Native search

Chrome routes queries to the [omnibox adapter](../src/bookmarks-local/omnibox.ts)
when the user types `fb` and presses **Tab**. Foldsby leaves ordinary
address-bar input and Chrome’s Bookmark Manager search alone.

For a text query, the worker [ranks local matches](../src/lib/bookmarks/search.ts)
and keeps up to six distinct, safe bookmark URLs. Selecting a result
and asking to review more matches take different paths.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/search-narrow.svg">
    <img src="diagrams/search.svg" alt="In fb mode, system design searches local bookmarks. Selecting a page checks its current ID and URL before opening. Selecting review shows matches in the side panel.">
  </picture>
</p>

[Address-bar lookups](../src/bookmarks-local/library-query.ts) share one
snapshot for up to 1.5 seconds. Native edits, changes to private collections
and consent changes invalidate both the cached snapshot and any in-flight
read. [Navigation](../src/bookmarks-local/omnibox-navigation.ts) verifies
the displayed bookmark's native ID and URL before opening it. A changed
target leads back to review. When Chrome signals cancellation immediately
before acceptance, Foldsby clears the visible title and keeps the last
choices in worker memory for up to 750 ms. An intervening lookup, session
start or consent withdrawal clears them sooner. Chrome can signal cancellation
when the user moves down to a suggestion. After the 750 ms grace period,
only the original window number remains, for up to 15 seconds from cancellation.
A change of focused window, a new query or a reset clears it. When the user
accepts an explicit review row, Chrome supplies the text again so the worker
can open the panel in the Enter gesture without another lookup. A review
request, including `? system design`, and an unmatched search use the
same transient delivery path as a right-click search. If Chrome declines
to open the panel, the normal library entry remains available.

In Foldsby 1.3.0, the `contextMenus` permission adds
**Search bookmarks with Foldsby** for selected text. After consent, using
this command opens the Chrome side panel in the originating window.
The [menu handler](../src/bookmarks-local/context-menus.ts) passes the
selection to the [selection handler](../src/bookmarks-local/selection-search.ts),
which calls `sidePanel.open` in the click gesture. It keeps at most one pending
query per window for 15 seconds, capped at 200 characters. Only a readiness
signal goes to other extension views. The [panel](../src/bookmarks-local/useSelectionSearch.ts)
requests the query on mount or when it receives the signal. The worker
checks the sender, the panel context, the window and consent before
returning the selection once. Chrome can omit a panel sender’s document ID
and report a window ID of `-1`, so the panel resolves its owner at mount.
A normal library tab cannot consume the query. The command requires no
page script or site access. The text stays in the panel’s search field
until edited or cleared. Foldsby keeps it out of URLs, persistent storage
and search history.

The development build also uses `contextMenus` for two commands on
Foldsby’s toolbar icon after consent. **Review folder names** opens the
name review. **Group folders** opens the grouping review. The worker
opens the library with a fixed URL fragment that identifies the requested
view. No bookmark data or selected text goes into that URL. Both commands
open a preview without changing the Chrome tree or requesting site access.

On Linux, Chrome can consume the **Ctrl+L** key press while delivering its
release to a focused panel input. The [keyboard handler](../src/bookmarks-local/panel-keyboard.ts)
observes only the side panel search field. When Chrome consumes the L press
but the focused field still receives its release, the field becomes read-only.
Focus loss, a pointer press or **Esc** resumes editing. **F6** followed by
**Ctrl+L** uses Chrome’s own focus traversal. No key is sent to the page or
the address bar. The library tab has no such handler, even at panel widths.

### Optional page features

Optional [page-description capture](../src/bookmarks-local/capture-metadata.ts)
runs independently of save suggestions. It requires agreement, an enabled
capture switch and site access. A one-time isolated script reads only the
declared description, Open Graph description and keywords in the matching
visible top frame. The worker checks permissions, the active tab and native
bookmark again before storing the result.

After a short delay, [the page adapter](../src/bookmarks-local/suggestions/page-review.ts)
checks the active tab and saved URL before injecting a temporary view into
the top frame. The isolated script renders a closed shadow root with
packaged styles and text. It leaves focus alone. Chrome can close its native
editor when the user clicks the page, including the card.

The [shared stylesheet](../src/ui/global.css) loads Geist from local WOFF2
assets under the extension's self-only font policy. The two Latin subsets
use a variable weight axis. System fonts cover other scripts. The
[page card](../src/bookmarks-local/suggestions/page-card.ts) uses the same
files as binary inputs to the browser’s FontFace API. The worker bundles
those bytes so the page needs no extension URL, network access or change
to its content policy. The card registers a separate random family for its
lifetime. It never derives that name from the port token. Disposal removes
its font faces without changing the host’s existing font rules.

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

The [move journal listener](../src/lib/bookmarks/pending-undo.ts) only
requests a recovery refresh when its own session record changes. An
unrelated folder cleanup receipt must not start another read that competes
with the next approved operation for the bookmark lock.

Chrome offers no transaction spanning native bookmarks and extension
storage. If a write fails, the journal can remain available for review.
An interrupted move must be resolved in the library. A later card can
replace a completed move’s Undo only with explicit approval.

### Duplicate review and deletion

**Keep oldest** and **Keep organized copy** preview checked removals and a
count. The latter favors a deeper named folder. **Delete for good** triggers
[validation](../src/bookmarks-local/deletion.ts) of the reviewed bookmarks
and the retained copy for each normalized URL. Manual bulk deletion can
remove every selected copy.

[Deletion recovery](../src/bookmarks-local/duplicate-undo.ts) records original
positions, titles, URLs and attached private data in session storage before
deletion. One single deletion and one batch can be pending. Undo checks the
original folders and sync scope, restores lower positions first and attaches
the saved data to the new bookmark IDs. A progress record lets a retry skip
completed work and refuse an ambiguous recreation.

## Testing

- `pnpm check` runs type checking, lint, unit tests, formatting and the build.
  The build rejects network and model API references in emitted JavaScript.
- `pnpm e2e` loads the build in disposable Chromium profiles. Requests are
  observed and blocked. A positive control verifies that the observers work.
  Fixture documents are fulfilled locally. The suite tests Chrome bookmark
  events, focus, real clicks, keyboard selection, storage and recovery.
- To check the browser's own UI, follow [the native shortcut test](native-test.md).
