const PRIVATE_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".home.arpa",
  ".corp",
  ".intranet",
];

/**
 * A host on the person's own network: a router page, an intranet name, a
 * dev server. Never probed. A single-label name and every IP literal count:
 * a public site is almost never bookmarked by its address, and a private one
 * often is.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost") return true;
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return true;
  if (!host.includes(".")) return true;
  return PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
