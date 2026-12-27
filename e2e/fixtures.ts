import { fileURLToPath } from "node:url";
import { chromium, expect, test as base, type Page, type Worker } from "@playwright/test";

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

export const test = base.extend<{ library: Page; site: Page }>({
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
  context: async ({}, use) => {
    // An empty userDataDir asks Playwright for a disposable, isolated profile.
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      offline: true,
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    const requests: string[] = [];
    const routed: string[] = [];
    const violations: string[] = [];
    try {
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
      await context.close();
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
