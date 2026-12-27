import { expect, it, vi } from "vitest";
import { applyDecision } from "../src/bookmarks-local/suggestions/approval";
import { matchSave, type RecentSave } from "../src/bookmarks-local/suggestions/session";
import { projectTree } from "../src/lib/bookmarks/manager";

function scenario() {
  const link = {
    id: "4",
    title: "Studio notes",
    url: "https://studio.test/notes",
    dateAdded: 500,
    index: 1,
    parentId: "2",
    syncing: false,
  };
  const data = projectTree([
    {
      id: "0",
      title: "",
      syncing: false,
      children: [
        {
          id: "1",
          title: "Bar",
          syncing: false,
          children: [
            { id: "2", title: "Inbox", parentId: "1", syncing: false, children: [link] },
            { id: "3", title: "Research", parentId: "1", syncing: false, children: [] },
          ],
        },
      ],
    },
  ]);
  const saved: RecentSave = {
    id: link.id,
    title: link.title,
    url: link.url,
    dateAdded: link.dateAdded,
    parentId: link.parentId,
    ancestors: ["2", "1", "3"],
    proposal: {
      id: "3",
      name: "Research",
      path: "Bar / Research",
      reason: "site",
      evidence: "studio.test",
    },
  };
  const review = matchSave(data, saved)!;
  const port = {
    current: vi.fn(async () => saved),
    enabled: vi.fn(async () => true),
    learn: vi.fn(async () => true),
    move: vi.fn(async () => ({ at: 0, entries: [] })),
    clear: vi.fn(async () => {}),
  };
  return { port, review, saved };
}

it("never switches to a newer review while a user approves", async () => {
  const { port, review, saved } = scenario();
  port.current.mockResolvedValue({ ...saved, id: "5" });
  await expect(applyDecision(port, review, review.destination)).rejects.toThrow(/changed/);
  expect(port.move).not.toHaveBeenCalled();
  expect(port.clear).not.toHaveBeenCalled();
});

it("keeps the review when the native move fails", async () => {
  const { port, review } = scenario();
  port.move.mockRejectedValue(new Error("native move failed"));
  await expect(applyDecision(port, review, review.destination)).rejects.toThrow(
    "native move failed",
  );
  expect(port.clear).not.toHaveBeenCalled();
  expect(port.learn).not.toHaveBeenCalled();
});

it("keeps a named source only after learning succeeds", async () => {
  const { port, review } = scenario();
  port.learn.mockResolvedValueOnce(false);
  await expect(applyDecision(port, review, "keep")).rejects.toThrow(/changed/);
  expect(port.clear).not.toHaveBeenCalled();
  await applyDecision(port, review, "keep");
  expect(port.clear).toHaveBeenCalledOnce();
  expect(port.move).not.toHaveBeenCalled();
});
