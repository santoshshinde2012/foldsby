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

`src/bookmarks-local/suggestions/eval-corpus.ts` holds a tuning library and a
separate holdout library. Leave-one-out places each page in Inbox and asks
whether the original folder is ranked first. The holdout set is not used to
choose weights.

Previous vote-only ranker on the holdout library: top-1 52.4%, top-3 52.4%,
coverage 52.4%, wrong 0, median latency about 60 ms on 6,000 bookmarks.

Current ranker on the same holdout library: top-1 66.7%, top-3 66.7%,
coverage 66.7%, wrong 0. Median latency stayed near 58 ms on 6,000 bookmarks.

The remaining misses are pages whose folder has no shared site, path, keyword,
or distinctive term. Those stay unsuggested rather than guessed.

## Limits

Cold start still depends on a folder name or topic match when a folder is
empty. Multilingual matching uses the shared tokenizer, including unspaced
scripts, but the topic lexicon is strongest for technology and a few finance
subjects. Filing review uses this ranker first and falls back to the older
name heuristic when the ranker abstains. Cleanup keeps its stricter sibling
matcher first, then asks this ranker only for leftover singletons with path,
keyword, or content evidence.
