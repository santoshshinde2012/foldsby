import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type BrowserContext } from "@playwright/test";

const dist = fileURLToPath(new URL("../dist", import.meta.url));

test("Arabic uses a right-to-left library after consent", async () => {
  const profile = mkdtempSync(join(tmpdir(), "foldsby-ar-"));
  let context: BrowserContext | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      offline: true,
      ...(process.env.FOLDSBY_TEST_CHROMIUM
        ? { executablePath: process.env.FOLDSBY_TEST_CHROMIUM }
        : { channel: "chromium" }),
      headless: true,
      locale: "ar",
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--lang=ar"],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const url = new URL("src/bookmarks-local/index.html", worker.url()).href;
    const page = context.pages()[0] ?? (await context.newPage());
    if (page.url() !== url) await page.goto(url);
    await page.getByRole("button", { name: "الموافقة وفتح المكتبة" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("searchbox", { name: "البحث في الإشارات المرجعية" })).toBeVisible();
  } finally {
    try {
      await context?.close();
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  }
});
