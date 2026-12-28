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

On this opaque-host holdout, the previous ranker scored top-1 22.5%, top-3
25.4%, coverage 26.8%, and 6 wrong suggestions. The current ranker scores
top-1 47.9%, top-3 47.9%, coverage 47.9%, and 0 wrong suggestions. The tuning
library moved from top-1 24.2% and 18 wrong suggestions to top-1 40.5% and 0
wrong suggestions.

Search uses the same local fields. A separate benchmark of 304 bookmarks and
26 queries scored top-1 100% and MRR 1.0 both before and after a modest BM25
rerank. Median query time on that set stayed about 2 ms. The rerank only
reorders bookmarks that already matched every required term. Library, side
panel, and omnibox all call `searchBookmarks`.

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
empty. A weak or tied result stays silent. Multilingual matching uses the
shared tokenizer, including unspaced scripts, plus a reviewed everyday
vocabulary and a script check so a Japanese page is not filed into an English
folder of the same subject when the evidence is only the topic name. Filing
review uses this ranker first and falls back to the older name heuristic when
the ranker abstains. Cleanup keeps its stricter sibling matcher first, then
asks this ranker only for leftover singletons with path, keyword, or content
evidence.
