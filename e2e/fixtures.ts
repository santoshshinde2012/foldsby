import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chromium,
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Worker,
} from "@playwright/test";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const control = "https://bookmarks-observer.invalid/";
const marker = "[bookmarks-offline-test] ";
const isWorker = (worker: Worker): boolean =>
  /^chrome-extension:\/\/[a-p]{32}\/worker\.js$/.test(worker.url());

// CSP may reject an attempted connection before routing can see it. A Chrome
// model download also happens outside the page's normal HTTP request stream.
function watchLocalOnly(prefix: string): void {
  globalThis.addEventListener("securitypolicyviolation", (event) => {
    const { blockedURI } = event as SecurityPolicyViolationEvent;
    if (/^(https?|wss?):/i.test(blockedURI)) console.error(prefix + blockedURI);
  });
  for (const api of [
    "LanguageModel",
    "Summarizer",
    "Writer",
    "Rewriter",
    "Translator",
    "LanguageDetector",
    "Proofreader",
  ]) {
    Object.defineProperty(globalThis, api, {
      configurable: true,
      get() {
        console.error(prefix + api);
        return undefined;
      },
    });
  }
}

const siteUrl = "https://studio.test/saved";
const sitePages = new WeakSet<Page>();

export const test = base.extend<{ library: Page; site: Page; grantSiteAccess: boolean }>({
  grantSiteAccess: [false, { option: true }],
  site: async ({ library }, use) => {
    const page = await library.context().newPage();
    sitePages.add(page);
    // This one navigation is fulfilled locally before the context's catch-all.
    await page.route(siteUrl, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        headers: {
          "Content-Security-Policy": "default-src 'none'; frame-src 'self'; style-src 'none'",
        },
        body: '<!doctype html><title>Studio</title><input aria-label="Draft">',
      }),
    );
    await page.goto(siteUrl);
    await page.bringToFront();
    await use(page);
  },
  context: async ({ grantSiteAccess }, use) => {
    const profile = mkdtempSync(join(tmpdir(), "foldsby-e2e-"));
    const launch = () =>
      chromium.launchPersistentContext(profile, {
        ...(process.env.FOLDSBY_TEST_CHROMIUM
          ? { executablePath: process.env.FOLDSBY_TEST_CHROMIUM }
          : { channel: "chromium" }),
        headless: true,
        offline: true,
        args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
      });
    let context: BrowserContext | undefined;
    const requests: string[] = [];
    const routed: string[] = [];
    const violations: string[] = [];
    try {
      if (grantSiteAccess) {
        context = await launch();
        const worker =
          context.serviceWorkers().find(isWorker) ??
          (await context.waitForEvent("serviceworker", { predicate: isWorker }));
        const id = new URL(worker.url()).host;
        await context.close();
        context = undefined;
        prepareAccess(profile, id);
      }
      context = await launch();
      // Context events include requests owned by the MV3 worker and new tabs.
      context.on("request", (request) => {
        if (
          request.url() === siteUrl &&
          request.isNavigationRequest() &&
          !request.serviceWorker() &&
          !request.frame().parentFrame() &&
          sitePages.delete(request.frame().page())
        )
          return;
        if (/^https?:/i.test(request.url())) requests.push(request.url());
      });
      context.on("console", (message) => {
        if (message.text().startsWith(marker)) violations.push(message.text());
      });
      await context.route(/^https?:/i, (route) => {
        routed.push(route.request().url());
        return route.abort();
      });
      await context.routeWebSocket(/^wss?:/i, (socket) => {
        violations.push(socket.url());
        return socket.close();
      });
      // Prove the observers see a request, even offline. This isolated tab
      // reaches neither the network nor the extension's CSP.
      const probe = await context.newPage();
      await expect(probe.goto(control)).rejects.toThrow();
      expect(requests).toEqual([control]);
      expect(routed).toEqual([control]);
      await context.addInitScript(watchLocalOnly, marker);
      await probe.goto("about:blank");
      await probe.evaluate(() => void Reflect.get(globalThis, "LanguageModel"));
      expect(violations).toEqual([marker + "LanguageModel"]);
      await probe.close();
      await use(context);
    } finally {
      try {
        await context?.close();
      } finally {
        rmSync(profile, { recursive: true, force: true });
      }
    }
    expect(requests).toEqual([control]);
    expect(routed).toEqual([control]);
    expect(violations).toEqual([marker + "LanguageModel"]);
  },
  library: async ({ context }, use) => {
    const worker =
      context.serviceWorkers().find(isWorker) ??
      (await context.waitForEvent("serviceworker", { predicate: isWorker }));
    const workerViolations: string[] = [];
    worker.on("console", (message) => {
      if (message.text().startsWith(marker)) workerViolations.push(message.text());
    });
    await worker.evaluate(watchLocalOnly, marker);
    const entry = new URL("src/bookmarks-local/index.html", worker.url()).href;
    const page =
      context.pages().find((tab) => tab.url() === entry) ??
      (await context.waitForEvent("page", { predicate: (tab) => tab.url() === entry }));
    await page.getByRole("button", { name: "Agree and open library" }).click();
    await expect(page.getByRole("searchbox", { name: "Search bookmarks" })).toBeVisible();
    await use(page);
    expect(workerViolations).toEqual([]);
  },
});

export { expect };

// Chromium cannot accept a native permissions prompt in headless mode.
// Only the access-specific Linux tests initialize a disposable profile with
// the two origins declared by the real manifest. Never edit protected settings.
function prepareAccess(profile: string, extensionId: string) {
  const prefsPath = join(profile, "Default/Preferences");
  const prefs = JSON.parse(readFileSync(prefsPath, "utf8")) as {
    extensions?: { settings?: Record<string, Record<string, unknown>> };
  };
  const settings = prefs.extensions?.settings?.[extensionId];
  if (!settings) throw new Error("Missing unpacked extension profile");
  const hosts = ["http://*/*", "https://*/*"];
  for (const key of ["granted_permissions", "active_permissions"] as const) {
    const current = (settings[key] ?? {}) as {
      api?: string[];
      explicit_host?: string[];
      manifest_permissions?: string[];
      scriptable_host?: string[];
    };
    settings[key] = {
      api: current.api ?? [],
      manifest_permissions: current.manifest_permissions ?? [],
      explicit_host: hosts,
      scriptable_host: hosts,
    };
  }
  writeFileSync(prefsPath, JSON.stringify(prefs));
}
