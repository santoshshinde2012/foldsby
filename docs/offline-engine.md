# How the offline engine works

[User guide](user-guide.md) · [Folder guide](folders.md) · [Local benchmark](#read-the-local-benchmark) · [Architecture](architecture.md)

Foldsby works with Chrome’s bookmark tree and the context you add to it.
It can search, suggest folders and compare predictions without visiting
saved pages. The extension bundles its vocabulary and ranking code.
The interface supports 16 languages. The built-in topic vocabulary is
primarily English.

## How Foldsby makes suggestions

**When you save a page**, Foldsby checks the folder choices it has learned
on this device. It then looks for a clear majority among distinct pages
from the same site or on the same topic. If those signals are sparse, it
can compare the new page with folder names and contents using BM25, a
text ranking method that accounts for folder size. It stays quiet when
the best match is already the current folder.
[See the save ranking rules](suggestion-ranking.md).

**When you organize existing folders**, Foldsby scans the whole library,
even during a filtered search.
It compares saved titles, site names, folder paths and your search keywords.
For one-bookmark folders, the engine also looks for topic clues in safe URL
path words. It ignores query strings, fragments and sensitive routes when
extracting those clues. Tracking copies of a page cannot establish a
pattern by themselves.

Foldsby checks for a clear existing destination before proposing a new
group. If a page has no clear home, the engine compares its subject with
a built-in vocabulary and patterns in nearby folders. A topic can be useful
for search even when there is too little evidence to move a folder.

**When you generate topics**, Foldsby checks your saved web bookmarks
against a [bundled vocabulary](../src/bookmarks-local/topic-vocabulary.ts).
A folder name can supply a new term when the full phrase occurs in titles
on at least two independent hosts. The [topic generator](../src/bookmarks-local/auto-topics.ts)
leaves out notes, captured page metadata and folder search keywords.
A broader subject can find its descendants. A match on one child never
automatically adds its siblings.

**When you review Chrome folders**, a temporary knowledge graph connects
folders to pages, sites and topics. Foldsby [ranks the proposed groups](../src/bookmarks-local/folders/collection-graph.ts)
in three steps.

1. Prefer groups that move fewer folders between the bookmarks bar and Other bookmarks.
2. Compare shared topics and terms using cosine similarity. A term shared by
   only two groups carries more weight than one shared by ten.
3. Break remaining ties in favor of groups supported by more distinct sites.

Only proposals that pass the [safety checks](architecture.md#native-folder-collections)
enter this ranking. The graph orders them for review and is discarded
after analysis. The [local benchmark](#read-the-local-benchmark) separately
tests how well Foldsby can predict existing placements.

### When a folder name has enough support

To replace a generic name, a topic needs at least two distinct pages and
support from at least two thirds of the eligible pages in that folder.
Foldsby also checks broad existing labels such as **Developer** and **Learn**.
A folder already named for a known subject needs stronger evidence before
Foldsby proposes a different subject. At least three distinct pages must
unanimously support the unrelated replacement.

For a parent folder, Foldsby compares the topics in each populated branch
with the pages saved directly in the parent. For example, React and Vue
share **Front End**. The first pass looks for agreement across all groups.

When that fails, a mixed parent needs at least eight distinct eligible pages.
A broader subject must cover at least two thirds of those pages. It must
also match at least half the pages in each of three or more groups, and
those groups must represent a majority of the populated groups. Direct
pages count together as one group. Empty children supply no votes.

A broad folder with only direct bookmarks can instead take a two-part
name when two independent topics each have at least two matches and
together cover two thirds of eligible pages. A third repeated subject
blocks this suggestion. Mixed names start unchecked.
[Grouping pages](folders.md#organize-mixed-folders) requires separate approval.

Suppose two articles in **New folder** clearly describe System Design.
Each solid block represents one distinct supporting page. Dotted blocks
represent other eligible pages. With three pages the topic qualifies.
With four, those same two votes fall short.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/evidence-narrow.svg">
    <img src="diagrams/evidence.svg" alt="Two System Design matches out of three eligible pages meet the naming threshold. Two out of four fall short.">
  </picture>
</p>

| What you already have                                      | What Foldsby can suggest                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A folder called **XD** with several Adobe XD pages         | Expand the name to **Adobe XD** and add terms such as `prototyping` and `interface design`.    |
| **Vue3** and **Vue** side by side in a learning collection | Rename **Vue3** to **Vue 3** and move it under **Vue**, keeping any nested examples together.  |
| **React Form Validation** beside **React**                 | Suggest **React / Form Validation**. Skipping the move also skips the shorter name.            |
| Technical Q&A and an existing **Documentation** folder     | Group verified reference material under **Documentation**. Ambiguous destinations are skipped. |

If a one-bookmark folder has a short uppercase brand name,
Foldsby can check it against the saved title and landing page address.
For example, if a folder called **ACME** holds a matching insurance
homepage, Foldsby can suggest **ACME Insurance** and terms such as `coverage`, `policies` and
`claims`. Both fields start unchecked. Choosing just the keywords helps
you find the page without renaming or moving the folder. Existing keywords
and learned destinations are protected.

### How mixed folders are grouped

A folder can have a useful name and still be hard to browse. Take a
**Developer** folder with 13 bookmarks. Foldsby first looks for repeated
subjects among the pages saved directly inside it. Six developer portals
and two code repositories form two groups. The other five pages get a
second look.

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/mixed-narrow.svg">
    <img src="diagrams/mixed.svg" alt="The preview groups 13 bookmarks in Developer into Developer platforms (6), Code repositories (2), Developer tools &amp; exports (2) and Articles &amp; community (3).">
  </picture>
</p>

Solid blocks show the eight pages grouped by repeated subject. Dotted
blocks show how context can help with the other five. This second pass
runs in **Dev**, **Developer** and **Developer platforms & repositories**.

- **Articles & community** needs technical articles at two distinct
  addresses. A profile can join when the handle in its title matches
  its profile address.
- **Developer tools & exports** pairs a recognized development tool
  with an image export. The title and sandbox address must agree on
  the image format. A Chrome inspector bookmark qualifies only for the
  inspector itself or its devices view, with a matching title.

Foldsby checks saved addresses without opening pages. It uses fixed
group names and keeps profile handles and address details out of them.
It needs two groups of at least two pages each before checking for
protected names and collisions. Unmatched pages stay in place. You can
[review the groups](folders.md#organize-mixed-folders) and accept just
one, independently of any parent rename.

## Read the local benchmark

Open **Group folders → Chrome folders → Analysis** to see how well Foldsby
can predict past folder choices. The benchmark
hides the newest eligible bookmark in each participating folder and learns
from up to 32 older examples per folder. Both methods predict the same
hidden pages.
Foldsby checks each prediction against the original folder. Folder names,
notes and tags are excluded from the prediction features.

| Method               | How it predicts a folder                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Site and topic graph | Compares sites, recurring hostname terms, topics and filtered title and path words with each folder’s profile. |
| Site alone           | Picks the folder with the most examples from the same hostname.                                                |

The [prediction graph](../src/bookmarks-local/folders/prediction-graph.ts)
gives distinctive clues more weight. For example, two sites such as
`blog.atlas.test` and `blog.orchid.test` can establish a recurring
hostname term that helps place `blog.north.test`. A single occurrence
cannot establish that pattern.

The graph also checks three kinds of semantic evidence.

| Signal           | Example                                                                                            | Safeguard                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Resource type    | A folder of webinars and screencasts can match a video on a new subject.                           | The format must recur across sites. To nominate a folder on its own, it must appear on every training page in that folder. |
| Specialist topic | A programming reference folder can match a related title and a recurring URL path.                 | All examples must share the topic. Words copied from a title into the URL cannot count as independent evidence.            |
| Related subjects | A folder containing PostgreSQL and MySQL can match SQLite through their shared Databases category. | At least two distinct subjects must support the category, and there must be no direct match, even a tie.                   |

These signals are evaluated in the benchmark. They never approve a move.
The graph uses the strongest applicable semantic match for each folder,
so overlapping clues do not accumulate extra votes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="folder-analysis-dark.png">
  <img src="folder-analysis.png" alt="Local folder analysis comparing predictions for the same held-out bookmarks in a sample library">
</picture>

In a separate [reproducible synthetic example](../src/bookmarks-local/folders/collection-analysis.test.ts)
several subjects share one site. The graph recovered **7 of 8** placements
(87.5%) and site matching recovered **3 of 8** (37.5%).

<p align="center">
  <picture>
    <source media="(max-width: 760px)" srcset="diagrams/benchmark-narrow.svg">
    <img src="diagrams/benchmark.svg" alt="On the same eight hidden pages in the synthetic test, site alone predicts three folders correctly and the site and topic graph predicts seven. Solid segments show correct predictions and dotted ones show misses.">
  </picture>
</p>

Your score depends on how you file pages. The benchmark measures how often
the engine predicts existing placements. It cannot tell you whether you’ll
like a proposed group or predict the accuracy of the save card.

The benchmark needs at least two eligible folders in one sync scope with
three distinct eligible pages directly in each. Ties and missing evidence
count as misses. The review shows an explanation when there is too little
data. Analysis time includes the local comparison and excludes loading the
tree, rendering and applying changes.
[See the evaluation rules](architecture.md#local-prediction-benchmark).

## Reproduce the comparison

Use the [development guide](development.md#run-the-benchmarks) to reproduce
the synthetic example or measure analysis time on a 1,000-bookmark fixture.

[Foldsby](../README.md) · [Save ranking rules](suggestion-ranking.md) · [Topic discovery](architecture.md#personal-topics-and-search-context)
