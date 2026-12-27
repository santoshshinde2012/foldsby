# Foldsby privacy and permissions

Foldsby searches and organizes bookmarks in your Chrome profile. It sends no
bookmarks, notes or usage data to the developer or any external service. It
doesn’t fetch saved pages, check links in the background or request remote
icons. Opening a bookmark visits its destination in a new tab.

## What stays in Chrome

| Location                | Data and retention                                                                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome bookmarks        | Titles, URLs, folder paths and save dates. Moves, renames and deletions change your real bookmarks and persist after uninstalling Foldsby.                                                   |
| Local extension storage | Notes, settings and learned folder preferences. Removing Foldsby clears this data. A note can remain available for review after its bookmark is deleted or its address changes.              |
| Session storage         | The latest eligible save and details needed to undo a move. Undo is available for up to seven days in the current session. Restarting Chrome or reloading the extension clears session data. |

**Chrome Sync is separate.** If Chrome syncs your bookmarks, changes can reach
your other devices. Turn off bookmark sync in Chrome for device-only bookmarks.

## Why Chrome asks for access

- **Bookmarks** lets Foldsby search the bookmark tree, notice new saves and
  make edits you confirm.
- **Storage** keeps the extension data listed above.
- **Scripting and access to HTTP and HTTPS sites** let Foldsby show a card
  without a toolbar click. Foldsby compares the active tab’s URL with the
  newly saved address. It adds the card only to the matching page’s top frame.
  It doesn’t read article text or form fields. The site can detect the card’s
  presence and observe interactions with it.

## Your controls

- Turn off **Show in-page suggestions** to prevent card injection while
  keeping suggestions in the toolbar and library. To restrict site access
  itself, open `chrome://extensions`, choose **Details** for Foldsby and
  adjust **Site access**.
- Turn off **Suggest folders on save** to stop new-save suggestions and
  learning from native folder changes. When enabled, the first folder change
  within two minutes of a save can teach a preference. Chrome doesn’t say
  whether you, sync or another extension made the change.
- Choose **×** to dismiss a suggestion without teaching a preference. After
  approving a move, **Undo** reverses the move and its lesson.
