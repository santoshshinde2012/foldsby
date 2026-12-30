import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

test("the standalone MV3 library searches native bookmarks offline without automatic page scripts or model access", async ({
  library,
}) => {
  const manifest = await library.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.name).toBe("Foldsby · Smart Bookmarks");
  expect(manifest.short_name).toBe("Foldsby");
  expect(manifest.description).toContain("works offline");
  await expect(library).toHaveTitle(manifest.name);
  await expect(library.getByRole("heading", { name: "Foldsby", exact: true })).toBeVisible();
  expect(manifest.action?.default_title).toBe(manifest.name);
  expect(manifest.action?.default_icon).toEqual(manifest.icons);
  for (const size of [16, 32, 48, 128]) {
    const icon = "icons/icon-" + size + ".png";
    expect(manifest.icons?.[size]).toBe(icon);
    expect(readFileSync(new URL("../dist/" + icon, import.meta.url))).toEqual(
      readFileSync(new URL("../" + icon, import.meta.url)),
    );
  }
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.key).toBeUndefined();
  expect(manifest.background).toEqual({ service_worker: "worker.js", type: "module" });
  expect(manifest.permissions?.slice().sort()).toEqual([
    "bookmarks",
    "contextMenus",
    "scripting",
    "sidePanel",
    "storage",
  ]);
  expect(manifest.optional_permissions ?? []).toEqual([]);
  expect(manifest.host_permissions ?? []).toEqual([]);
  expect(manifest.optional_host_permissions?.slice().sort()).toEqual(["http://*/*", "https://*/*"]);
  expect(manifest.omnibox).toEqual({ keyword: "fb" });
  expect(manifest.side_panel).toEqual({ default_path: "src/bookmarks-local/index.html" });
  expect(manifest.content_scripts ?? []).toEqual([]);
  expect(manifest.externally_connectable).toBeUndefined();
  expect(manifest.web_accessible_resources ?? []).toEqual([]);
  const policy = manifest.content_security_policy;
  if (!policy || typeof policy === "string") throw new Error("Missing MV3 extension page policy");
  expect(policy.extension_pages?.split(/;\s*/).sort()).toEqual(
    [
      "default-src 'none'",
      "connect-src 'none'",
      "script-src 'self'",
      "worker-src 'self'",
      "style-src 'self'",
      "img-src 'self'",
      "font-src 'self'",
      "object-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
    ].sort(),
  );

  expect(await library.evaluate(() => navigator.onLine)).toBe(false);
  await library.evaluate(async () => {
    await chrome.bookmarks.create({ title: "ES6 handbook", url: "https://books.test/handbook" });
    await chrome.bookmarks.create({ title: "Sourdough", url: "https://baking.test/bread" });
  });
  await expect(library.getByText("Sourdough", { exact: true })).toBeVisible();
  // This uses the bundled topic lexicon. The literal query is absent from the
  // bookmark and its address, so a native substring search cannot pass.
  await library.getByRole("searchbox", { name: "Search bookmarks" }).fill("javascript");
  await expect(library.getByText("ES6 handbook", { exact: true })).toBeVisible();
  await expect(library.getByText("Sourdough", { exact: true })).toHaveCount(0);
  await library.reload();
  await expect(library.getByRole("button", { name: "Review duplicates" })).toBeVisible();
  await expect(library.getByRole("button", { name: "Review filing" })).toBeVisible();
});

test("a fresh profile registers distinct library and side panel shortcuts", async ({ library }) => {
  const keys = await library.evaluate(async () => {
    const commands = await chrome.commands.getAll();
    return ["open-library", "open-side-panel"].map(
      (name) => commands.find((c) => c.name === name)?.shortcut ?? "",
    );
  });
  expect(keys).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/)]);
  expect(new Set(keys).size).toBe(2);
});
