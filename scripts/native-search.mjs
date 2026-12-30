// Playwright's page keyboard cannot reach Chrome's address bar or context menu.
// Use the same offline Docker image as profile tests, with a private X display.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";

assert(
  existsSync("/.dockerenv") && process.env.XAUTHORITY?.includes("xvfb-run."),
  "Use pnpm e2e:native",
);
const keys = (...names) => promisify(execFile)("python3", ["scripts/native-keys.py", ...names]);
const context = await chromium.launchPersistentContext("", {
  executablePath: process.env.FOLDSBY_TEST_CHROMIUM,
  headless: false,
  offline: true,
  viewport: null,
  args: [
    "--disable-extensions-except=/suite/dist",
    "--load-extension=/suite/dist",
    "--window-size=1440,950",
    "--window-position=0,0",
  ],
});
context.setDefaultTimeout(30000);
try {
  console.log("Native test profile opened");
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const entry = new URL("src/bookmarks-local/index.html", worker.url()).href;
  const library =
    context.pages().find((page) => page.url() === entry) ??
    (await context.waitForEvent("page", { predicate: (page) => page.url() === entry }));
  const snapshot = () =>
    library.evaluate(async () =>
      JSON.stringify(await chrome.bookmarks.getTree(), (k, v) =>
        ["dateLastUsed", "dateGroupModified"].includes(k) ? undefined : v,
      ),
    );
  await library.evaluate(async () => {
    const folder = await chrome.bookmarks.create({ title: "Learn" });
    for (const [title, slug] of [
      ["System Design Primer", "primer"],
      ["System Design Interview", "interview"],
      ["Decorator Design Pattern", "decorator"],
    ])
      await chrome.bookmarks.create({
        parentId: folder.id,
        title,
        url: "https://saved.test/" + slug,
      });
  });
  const before = await snapshot();
  await library.getByRole("button", { name: "Agree and open library" }).click();
  await expect(library.getByRole("article")).toHaveCount(3);
  const site = await context.newPage();
  const reading = "https://reading.test/notes";
  const destination = "https://saved.test/decorator";
  await site.route(reading, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Decorator Design Pattern</h1><h2>System Design</h2>",
    }),
  );
  await site.route(destination, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Local test destination</title>" }),
  );
  await site.goto(reading);
  await site.bringToFront();
  const panel = async (query, names) => {
    await expect
      .poll(
        () =>
          library.evaluate(() =>
            chrome.extension
              .getViews()
              .filter((view) => view !== window)
              .map((view) => ({
                query: view.document.querySelector("input[type=search]")?.value,
                names: Array.from(view.document.querySelectorAll("article"), (row) =>
                  row.getAttribute("aria-label"),
                ).sort(),
              })),
          ),
        { timeout: 12000 },
      )
      .toEqual([{ query, names }]);
    assert.equal(site.url(), reading);
    await expect(library.getByRole("searchbox")).toHaveValue("");
    console.log("Panel verified", query);
  };
  const keyword = async (text, ...choice) => {
    // F6 leaves a focused side panel through Chrome's own pane traversal.
    // A click here would hide stale keyboard focus after an omnibox miss.
    const panelFocused = () =>
      library.evaluate(() =>
        chrome.extension.getViews().some((view) => view !== window && view.document.hasFocus()),
      );
    if (await panelFocused()) {
      await keys("F6");
      await expect.poll(panelFocused).toBe(false);
    }
    await keys(
      "Control_L+l",
      "f",
      "b",
      "Tab",
      ...Array.from(text, (c) => (c === " " ? "space" : c)),
    );
    await wait(1400);
    if (choice.length) {
      await keys(...choice);
      // Chrome cancels the text session when the user arrows onto a row.
      // Allow time to read the review action before accepting it.
      await wait(2100);
    }
    await keys("Return");
  };
  const designs = ["System Design Interview", "System Design Primer"];
  await keyword("unmatched");
  await panel("unmatched", []);
  const panelState = () =>
    library.evaluate(() => {
      const panel = chrome.extension.getViews().find((view) => view !== window);
      const field = panel?.document.querySelector("input[type=search]");
      return {
        focused: panel?.document.hasFocus(),
        guarded: field?.readOnly,
        hint: panel?.document.getElementById("panel-address-help")?.textContent,
      };
    });
  assert.match((await panelState()).hint, /F6.*Ctrl.*L/);
  // A missed query should be editable immediately, without a click or
  // re-entering Foldsby's address-bar mode.
  await keys("Control_L+a", ..."system");
  await panel("system", designs);
  // Check direct Ctrl+L too. If Chromium retains panel focus after consuming
  // the chord, keystrokes intended for Chrome must not change the old query.
  await keys("Control_L+l");
  if ((await panelState()).focused) {
    await keys("f", "b");
    await panel("system", designs);
    assert.equal((await panelState()).guarded, true);
    await keys("Escape");
    assert.equal((await panelState()).guarded, false);
    await panel("system", designs);
    console.log("Retained focus protected the query and Escape resumed editing");
  } else {
    await keys("Escape");
  }
  await keyword("system design", "Down", "Down");
  await panel("system design", designs);
  await keyword("unmatched");
  await panel("unmatched", []);
  await keyword("system design", "Down", "Down");
  await panel("system design", designs);
  assert.equal((await panelState()).guarded, false);
  assert.equal(await snapshot(), before);
  console.log("Consecutive searches verified without a pointer");
  // With a plain selection the final command is Inspect. Foldsby is the
  // only installed extension in this profile, immediately above that item.
  for (const [tag, query, names] of [
    ["h1", "Decorator Design Pattern", ["Decorator Design Pattern"]],
    ["h2", "System Design", designs],
  ]) {
    const heading = site.locator(tag);
    await heading.selectText();
    await heading.click({ button: "right", position: { x: 22, y: 12 } });
    await wait(450);
    await keys("End", "Up", "Return");
    await panel(query, names);
  }
  await keyword("decorator");
  await site.waitForURL(destination, { timeout: 8000 });
  assert.equal(await snapshot(), before);
  console.log("Enter reached the displayed bookmark and the native tree is unchanged.");
} finally {
  await context.close();
}
