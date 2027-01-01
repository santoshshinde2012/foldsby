# Test Chrome’s native bookmark dialog

Use a disposable profile. The test adds and moves real Chrome bookmarks.
The browser automation suite creates bookmarks with Chrome’s API. A separate
native test exercises the browser shortcut and the editor outside the page.

1. Load the [unpacked build](development.md#install-from-source). Choose **Agree and open library**. Give it access to your test
   site. Create **Research**, **Inbox** and a third folder, **Reading**, so the
   alternate folder picker is available.
2. Save two different pages from one site in **Research**. Save an unrelated
   page in **Inbox** so Chrome offers it for the next save. Open a third,
   unbookmarked page on the first site.
3. Disconnect the test environment from the network. Leave the page loaded.
   Press **Ctrl+D** or **⌘D**. Check that the native editor stays open and
   the bookmark name remains editable when Foldsby appears. Check that the
   current folder is **Inbox** and the suggestion is **Research**.
4. Click **Move here** while the editor is open. Verify the editor closes
   normally, the same bookmark moves once, and **Undo** restores its original
   folder and position.
5. Repeat with another new page. Close the editor with **Escape** and choose
   a different folder on the card. Confirm the move. Verify a later similar
   save uses the new preference. If Chrome already saves to that folder,
   Foldsby should stay quiet.
6. Edit an existing bookmark with the same shortcut. Check that the native
   editor opens and the number of bookmarks does not increase.
7. Withhold site access and create a new save that has a clear match.
   Check for the toolbar badge and the absence of an in-page card.

## Check other entry points

1. Confirm both Foldsby shortcuts are assigned in `chrome://extensions/shortcuts`.
   In a fresh profile, press **Alt+Shift+F** (**Option+Shift+F** on macOS)
   twice from a web page. Verify Chrome reuses one library tab.
2. Return to the page. Press **Ctrl+Shift+Y** (**⌘+Shift+Y** on macOS)
   and verify the side panel shows the same test bookmarks.
3. Type `fb` in the address bar, press **Tab** and enter a saved title.
   Verify the bookmark and its folder appear. Press **Escape** to cancel.

## Open folder reviews from Chrome

1. Pin Foldsby in the disposable profile. In the library, enter a search
   term and leave that tab open. Switch to a different tab.
2. Right-click Foldsby’s toolbar icon. Choose **Review folder names**.
   Confirm the existing library opens with **Folder suggestions** and
   that no new tab appears.
3. Close the dialog. Check that your search remains, then choose **Group
   folders** from the same menu. With only mixed groups available, verify
   **Mixed folders** is active. Check **Review changes** without approving.
4. Close and reload the library. Confirm no review reopens and the saved
   titles, folders and positions are unchanged. The
   [navigation tests](../e2e/toolbar-review.spec.ts) exercise the review
   destinations and preserve active drafts during a second request.

## Repeat address-bar searches on Linux

Run `pnpm e2e:native` with the [cached browser image](development.md#browser-tests)
or use the disposable profile above. Save two System Design pages for this check.

1. Press **Ctrl+L**, type `fb`, press **Tab**, type an unmatched phrase and press
   **Enter**. Replace the miss in the focused panel field with **Ctrl+A** and `system`.
2. Try **Ctrl+L** directly. If Chrome keeps focus in the panel, check for the
   keyboard hint and verify typing `fb` leaves `system` unchanged. Press **Esc**
   to resume editing.
3. From the focused panel press **F6**, then **Ctrl+L**. Use `fb` and **Tab**
   to search for `system design`. Use the arrow keys to highlight **Review results
   in the side panel**. Pause for two seconds before pressing **Enter**. Verify
   that both matches appear. Repeat without clicking the page. The article and bookmark tree should remain unchanged.

To inspect network activity, use the extension service worker’s DevTools
from `chrome://extensions` and the test page’s Network panel. Start recording
after loading the page. Opening a bookmarked URL deliberately navigates
to that site and is outside the offline analysis test.
