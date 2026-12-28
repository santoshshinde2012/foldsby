import { afterEach, expect, it, vi } from "vitest";
import { bumpPrivateRevision, PRIVATE_REVISION_KEY } from "./collection-store";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("writes a unique private revision even within the same millisecond", async () => {
  const writes: unknown[] = [];
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        set: async (entries: Record<string, unknown>) => {
          writes.push(entries[PRIVATE_REVISION_KEY]);
        },
      },
    },
  });
  vi.spyOn(Date, "now").mockReturnValue(1000);
  await bumpPrivateRevision();
  await bumpPrivateRevision();
  expect(writes[0]).not.toBe(writes[1]);
  expect(String(writes[0])).toContain("1000-");
});
