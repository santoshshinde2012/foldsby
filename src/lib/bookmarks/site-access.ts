/** Optional HTTP(S) origins requested only when a feature needs page access. */
export const SITE_ORIGINS = ["http://*/*", "https://*/*"] as const;

export async function hasSiteAccess(): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}

export async function requestSiteAccess(): Promise<boolean> {
  try {
    return await chrome.permissions.request({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}

export async function revokeSiteAccess(): Promise<boolean> {
  try {
    return await chrome.permissions.remove({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}
