import { z } from "zod";
import type { BOOKMARK_DATA_KEYS } from "./data-keys";
import { collectionKey } from "./private-key";

type Collection = (typeof BOOKMARK_DATA_KEYS)[keyof typeof BOOKMARK_DATA_KEYS];
const envelope = z
  .object({
    version: z.literal(1),
    iv: z.string().length(16),
    ciphertext: z.string().min(24),
  })
  .strict();
const utf8 = new TextEncoder();

// Chrome extension storage accepts JSON values. Chunk the conversion to
// avoid passing an entire notebook as arguments to String.fromCharCode.
function encode(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

export async function writeCollection(name: Collection, rows: readonly unknown[]): Promise<void> {
  const key = await collectionKey(true);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(name) },
    key,
    utf8.encode(JSON.stringify(rows)),
  );
  const sealed = { version: 1, iv: encode(iv), ciphertext: encode(new Uint8Array(bytes)) };
  await chrome.storage.local.set({ [name]: sealed });
}

// The caller holds its normal collection lock for reads as well as writes.
// A pre-encryption array is validated first and only replaced in one set.
// Unknown formats, failed decryption and failed migration must all abort
// the caller's mutation, even when its intended result is an empty list.
export async function readCollection<T>(
  name: Collection,
  parse: (value: unknown) => T[],
  { migrate = true } = {},
): Promise<T[]> {
  const raw: unknown = (await chrome.storage.local.get(name))[name];
  if (raw === undefined) return [];
  if (Array.isArray(raw)) {
    const validated = parse(raw);
    if (migrate) await writeCollection(name, raw);
    return validated;
  }
  const sealed = envelope.parse(raw);
  const iv = decode(sealed.iv);
  if (iv.length !== 12) throw new Error("Invalid bookmark collection IV");
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(name) },
    await collectionKey(false),
    decode(sealed.ciphertext),
  );
  return parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data)));
}
