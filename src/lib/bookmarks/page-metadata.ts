import { z } from "zod";
import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS } from "./data-keys";
import { readCollection, writeCollection } from "./private-collections";

export const PAGE_METADATA_MAX_CHARS = 500;
export const PAGE_METADATA_MAX_SOURCES = 50_000;
export const METADATA_KEY = "bookmarks.capturePageMetadata";

const LOCK = COLLECTION_LOCKS.metadata;
const MAX_BOOKMARK_ID_CHARS = 256;
const MAX_BOOKMARK_URL_CHARS = 2048;
const field = z.string().max(PAGE_METADATA_MAX_CHARS);

export const PageMetadataRecordSchema = z
  .object({
    bookmarkId: z.string().min(1).max(MAX_BOOKMARK_ID_CHARS),
    url: z.string().min(1).max(MAX_BOOKMARK_URL_CHARS),
    description: field,
    ogDescription: field,
    keywords: field,
    capturedAt: z.number().int().nonnegative(),
  })
  .strict();

export type PageMetadataRecord = z.infer<typeof PageMetadataRecordSchema>;

export interface CapturedPageMetadata {
  description: string;
  ogDescription: string;
  keywords: string;
}

export class PageMetadataError extends Error {
  constructor(
    public readonly code: "invalid" | "storage",
    message: string,
  ) {
    super(message);
    this.name = "PageMetadataError";
  }
}

export function clipMetadataField(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, PAGE_METADATA_MAX_CHARS)
    : "";
}

export function metadataSearchText(
  record: Pick<PageMetadataRecord, "description" | "ogDescription" | "keywords">,
): string {
  return [record.description, record.ogDescription, record.keywords].filter(Boolean).join(" ");
}

function parseRecords(raw: unknown): PageMetadataRecord[] {
  if (raw === undefined) return [];
  const rows = PageMetadataRecordSchema.array().max(PAGE_METADATA_MAX_SOURCES).parse(raw);
  if (new Set(rows.map((row) => row.bookmarkId)).size !== rows.length) {
    throw new PageMetadataError("storage", "Duplicate page metadata");
  }
  return rows;
}

async function readStored(): Promise<PageMetadataRecord[]> {
  try {
    return await readCollection(BOOKMARK_DATA_KEYS.metadata, parseRecords);
  } catch {
    throw new PageMetadataError("storage", "Could not read page metadata");
  }
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(LOCK, fn) : fn();
}

export async function metadataCaptureEnabled(): Promise<boolean> {
  return (await chrome.storage.local.get(METADATA_KEY))[METADATA_KEY] === true;
}

export async function setMetadataCaptureEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [METADATA_KEY]: enabled });
}

export async function readPageMetadata(): Promise<PageMetadataRecord[]> {
  return withLock(readStored);
}

export async function savePageMetadata(
  bookmarkId: string,
  url: string,
  captured: CapturedPageMetadata,
  now = Date.now(),
  canCommit?: () => Promise<boolean>,
): Promise<void> {
  const record = PageMetadataRecordSchema.parse({
    bookmarkId,
    url,
    description: clipMetadataField(captured.description),
    ogDescription: clipMetadataField(captured.ogDescription),
    keywords: clipMetadataField(captured.keywords),
    capturedAt: now,
  });
  if (!record.description && !record.ogDescription && !record.keywords) return;
  await withLock(async () => {
    const records = (await readStored()).filter((row) => row.bookmarkId !== bookmarkId);
    if (records.length >= PAGE_METADATA_MAX_SOURCES) {
      throw new PageMetadataError("invalid", "Too many page descriptions");
    }
    if (canCommit && !(await canCommit())) return;
    records.push(record);
    await writeCollection(BOOKMARK_DATA_KEYS.metadata, records);
  });
}
