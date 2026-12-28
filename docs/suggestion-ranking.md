# Folder suggestion ranking

Foldsby ranks folders entirely on the device. The ranker is deterministic and
does not download a model.

## Signals

Used when they are already available locally:

- Bookmark title, host, and URL path. Query strings and fragments are ignored.
- Folder names and the pages already filed in each folder.
- Notes, tags, and folder keywords stored by the user.
- Opt-in page descriptions captured at save time.
- Learned filing rules from moves, **Keep here**, and native corrections.
- Recency of the newest page already in a folder, as a small tie-breaker.
- A miss when the user chooses **Keep here** and rejects the suggested folder.
  Choosing another folder rewrites the learned rule, and Undo restores that journal.

Not used:

- Nearby tabs or opener tabs. Chrome would need a broader tabs permission,
  and Foldsby does not add required permissions.
- Page form fields or other sensitive input.
- Network lookups or Chrome built-in AI.

## Approach

A learned rule wins when it still names one writable folder. Otherwise the
ranker first uses the previous distinct-page vote: two or more pages from the
same site or subject, with a majority. If that vote abstains, each folder is
scored as a document with BM25 plus site, path, topic, and keyword features.
A suggestion is shown only when the winner clears a score floor and a margin
over the runner-up. Weak or tied evidence stays silent.

BM25 was chosen over a plain token count because folder size varies, and over
embeddings because the extension cannot download a model. The older vote stays
in front so established site and topic matches keep their previous behavior.

## Evaluation

`src/bookmarks-local/suggestions/eval-corpus.ts` holds a tuning library of 153
bookmarks and a separate holdout library of 142 bookmarks. Together they cover
travel, cooking, finance, health, shopping, news, work, gardening, and
technology, plus Japanese, Chinese, German, Spanish, French, Hindi, Russian,
and Arabic pages. Most pages have their own host, so a same-site vote cannot
carry the result. Leave-one-out places each page in Inbox and asks whether the
original folder is ranked first. The holdout set is not used to choose weights.
These fixtures stay in source and tests. They are not imported by the extension
bundle.

On this opaque-host holdout, main (`d64ee3e`) scored top-1 16.2%, coverage
19.0%, and 4 wrong suggestions. The `276a58b` ranker scored top-1 47.9% and 0
wrong suggestions. The current ranker scores top-1 43.7%, top-3 43.7%,
coverage 43.7%, and 0 wrong suggestions. The tuning library is top-1 37.3%
with 0 wrong suggestions.

An independent library of 94 bookmarks was frozen before these ranking
changes and was not used to choose weights. On that set, main scored 12.8%
accuracy with 7 wrong suggestions, `276a58b` scored 46.8% accuracy with 14
wrong suggestions, and the current ranker scores 44.7% accuracy with 14 wrong
suggestions. Ambiguous one-word pages are counted correct only when the
ranker stays silent.

Search uses the same local fields. A separate benchmark of 304 bookmarks and
26 queries still scores top-1 100% and MRR 1.0. A harder benchmark of 248
bookmarks and 8 queries, built so recency alone does not pick the focused
page, scored top-1 75% and MRR 0.875 on main and on `276a58b`. The current
search ranks that harder set at top-1 100% and MRR 1.0 by using library-wide
document frequency and real term frequencies. The rerank only reorders
bookmarks that already matched every required term. Library, side panel, and
omnibox all call `searchBookmarks`.

The remaining suggestion misses are pages whose folder has no shared site,
path, keyword, or distinctive term. Those stay unsuggested rather than guessed.

## Usage signal

Foldsby does not record bookmark opens. Chrome's bookmark API does not expose
visit counts, and reading history would need a new permission. Counting only
opens inside Foldsby would rank the bookmarks a person happens to open from
the library above bookmarks opened from Chrome itself. Save date remains the
recency signal.

## Limits

Cold start still depends on a folder name or topic match when a folder is
empty. A weak or tied result stays silent. A single ambiguous word such as
“train” or “cookie” is not enough to choose a topic. Custom folder names are
recognized from the pages already filed there. Mixed-script libraries are
normal: an English folder can hold Japanese, Korean, Hindi, Russian or Arabic
pages, and a same-script folder is preferred only when it actually holds pages
in that script. Filing review uses this ranker first and falls back to the
older name heuristic when the ranker abstains. Cleanup keeps its stricter
sibling matcher first, then asks this ranker only for leftover singletons with
path, keyword, or content evidence.
