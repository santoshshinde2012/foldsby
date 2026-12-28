import { afterEach, expect, it, vi } from "vitest";
import { normalizeTags } from "./tags";
import { clipMetadataField, metadataSearchText } from "./page-metadata";
import { readDeclaredPageMetadata } from "../../bookmarks-local/capture-metadata";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("normalizes, deduplicates and bounds tags", () => {
  expect(normalizeTags([" React ", "react", "Hooks"])).toEqual(["React", "Hooks"]);
});

it("clips declared metadata and never needs article text", () => {
  expect(clipMetadataField("  Hello   world  ")).toBe("Hello world");
  expect(metadataSearchText({ description: "A", ogDescription: "B", keywords: "C" })).toBe("A B C");
});

it("reads only description and keyword meta tags", () => {
  const url = "https://example.test";
  vi.stubGlobal("location", { href: url });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    querySelector(selector: string) {
      const values: Record<string, string> = {
        'meta[name="description"]': "Saved description",
        'meta[property="og:description"]': "Open Graph",
        'meta[name="keywords"]': "alpha, beta",
      };
      return values[selector] ? { getAttribute: () => values[selector] } : null;
    },
  });
  expect(readDeclaredPageMetadata(url)).toEqual({
    description: "Saved description",
    ogDescription: "Open Graph",
    keywords: "alpha, beta",
  });
});
