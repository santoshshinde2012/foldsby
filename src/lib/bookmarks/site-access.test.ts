import { afterEach, expect, it, vi } from "vitest";
import { hasSiteAccess, requestSiteAccess, SITE_ORIGINS } from "./site-access";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads and requests optional host permissions", async () => {
  const contains = vi.fn(async () => false);
  const request = vi.fn(async () => true);
  vi.stubGlobal("chrome", { permissions: { contains, request } });
  expect(await hasSiteAccess()).toBe(false);
  expect(await requestSiteAccess()).toBe(true);
  expect(contains).toHaveBeenCalledWith({ origins: [...SITE_ORIGINS] });
  expect(request).toHaveBeenCalledWith({ origins: [...SITE_ORIGINS] });
});
