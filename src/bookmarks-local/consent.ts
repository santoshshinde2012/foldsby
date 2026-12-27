// Both the MV3 worker and extension pages start independently. A missing or
// malformed choice must never be treated as permission to read the library.
export const CONSENT_KEY = "foldsby.consent.v1";

export async function hasConsent(): Promise<boolean> {
  return (await chrome.storage.local.get(CONSENT_KEY))[CONSENT_KEY] === true;
}

export async function grantConsent(): Promise<void> {
  await chrome.storage.local.set({ [CONSENT_KEY]: true });
}
