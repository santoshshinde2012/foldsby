# Folder suggestion ranking

Foldsby ranks folders entirely on the device. It uses local evidence and
does not download a model, read browser history or inspect nearby tabs.

## Save suggestions

Only named, writable folders in the bookmark's own permanent Chrome root
and sync scope are eligible. Private, non-web and credentialed URLs are
excluded. The ranker ignores query strings and fragments when extracting
words from URLs.

A learned rule takes priority when it identifies one eligible folder.
Choosing another folder updates the rule. **Keep here** records a rejection,
and Undo restores the journal.

Otherwise distinct saved pages vote for a site or subject. Copies of the
page under review are excluded. A page saved in two eligible folders is
disputed and cannot vote. A winner needs at least two supporting pages and
a majority. A split vote or a tie between different winners stops the
suggestion.

When there is no decisive vote, BM25 scores each folder using its name,
filed pages, user notes, tags, declared keywords and any opt-in page
descriptions. BM25 accounts for folder size. The ranker also considers
site, topic, script, recency and the URL path. A path counts only on the
same host. Repeated slugs such as `/docs/getting-started` on unrelated sites
cannot establish a content match on their own.

A scored profile must reach 1.35 and beat the runner-up by at least 0.35,
including when the match came from a keyword or topic. With sparse history,
a distinct folder name or topic parent can still match under the separate
name coverage policy. A suggestion to stay in the current folder is silent.

## Reviewing many bookmarks

Filing review indexes votes, folder names and declared keywords once per
snapshot. The query and selected folder limit which pages are reviewed.
Supporting evidence can come from other folders in the same root, even
when those pages are outside the search results. Review applies learned
rules, distinct-page majorities and unambiguous keyword or name matches.
It skips the per-save BM25 pass. The reviewer yields during indexing and
matching so a new query or tree can cancel it.

Review skips signals spanning more than 64 candidate folders. Above
50,000 bookmarks or 10,000 folders, it uses learned rules and names only,
since a truncated history could create a false majority. Review reports
a partial scan when it reaches a work limit.

Cleanup uses its own sibling index for folders containing one page.
Supporting evidence can include an explicit keyword, recurring words
corroborated by both title and path, or a repeated route on the same host.
It never rebuilds the entire save index for each unplaced page.

## Evaluation

All fixtures are synthetic, live in source and tests, and stay out of the
extension bundle. The evaluation temporarily places one page at a time in
Inbox. The 153-page tuning library and separate 142-page holdout cover
everyday interests, work and technology in multiple languages. Most hosts
are unique. The 94-page independent library also includes ambiguous examples
where abstaining is the correct outcome.

The following results compare the unchanged fixtures at `2525ded` and
after the scope and ambiguity checks.

| Suggestion benchmark | Previous correct | Current correct | Previous wrong | Current wrong |
| -------------------- | ---------------: | --------------: | -------------: | ------------: |
| Tuning               |           57/153 |          57/153 |              0 |             0 |
| Holdout              |           62/142 |          62/142 |              0 |             0 |
| Independent          |            42/94 |           37/94 |             14 |            12 |

On the holdout, top-1, top-3 and coverage are all 43.7%. On the independent
set, the stricter ranker makes two fewer incorrect suggestions and loses
five correct outcomes. It suggests a folder for 42 pages and abstains on 52. These small fixtures measure specific behaviors and cannot predict
accuracy on a personal library.

## Search

The library, side panel and omnibox use `searchBookmarks`. BM25 reorders
only bookmarks that already match every required term. Document frequencies
are cached across queries and invalidated when indexed fields or scope
change. Inherited folder keywords and opt-in descriptions remain searchable,
including typo matching. Repeating those words adds no BM25 weight and
does not dilute the main fields through document length.

Both search benchmarks retained 100% top-1 and a mean reciprocal rank of
1.0. The standard set has 304 bookmarks and 26 queries. The harder set has
248 bookmarks and 8 queries where recency alone cannot identify the target.

## Limits

Foldsby does not track opens. Chrome's bookmarks API does not supply visit
counts, so save date remains the recency signal. A folder without prior
pages relies on its name or topic. An ambiguous word such as “train” or
“cookie” alone cannot establish a topic. Mixed-script libraries are
supported, including English folder labels with Japanese or Korean pages.
