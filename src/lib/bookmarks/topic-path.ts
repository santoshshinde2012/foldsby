import { isPrivateHost } from "./link-health";

/** Parse only addresses eligible for local bookmark classification. */
export function webAddress(address: string): URL | undefined {
  if (address.length > 2048) return;
  try {
    const url = new URL(address);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      isPrivateHost(url.hostname)
    )
      return;
    return url;
  } catch {
    return;
  }
}

const sensitiveRoute = new Set(
  (
    "login logout signin signout signup auth auth0 authenticate authorization oauth oauth2 sso callback redirect " +
    "reset resetpassword password passwordreset recover recovery account accounts profile profiles session sessionid sessions " +
    "private token tokens accesstoken refreshtoken idtoken access secret secrets credentials key keys apikey verify verification invite confirm"
  ).split(" "),
);
export const embeddedHost = /\.[\p{L}]{2,}(?:$|[^\p{L}])/u;

// Reject an entire identifier before tokenization can turn an opaque ID
// into a handful of plausible short words. Keep topic labels like k8s.
export function opaque(chunk: string): boolean {
  if (/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/iu.test(chunk)) return true;
  if (chunk.length >= 14 && (chunk.match(/[a-z](?=\d)|\d(?=[a-z])/giu)?.length ?? 0) >= 3)
    return true;
  return (chunk.match(/[a-z\d]+/giu) ?? []).some(
    (part) =>
      part.length >= 22 ||
      (part.length >= 8 && (/^[a-f\d]+$/iu.test(part) || /\d/u.test(part))) ||
      (part.length >= 12 && /[a-z]/u.test(part) && /[A-Z].*[A-Z].*[A-Z]/u.test(part)),
  );
}

/** Decoded, bounded-by-caller path components for local matching. A withheld
 * path is distinct from a usable path that happens to contain no terms. */
export function pathParts(pathname: string): string[] | undefined {
  let path: string;
  try {
    path = decodeURIComponent(pathname).normalize("NFKC");
  } catch {
    return;
  }
  // A secret may follow a route in another segment. Drop the whole path
  // for private routes, embedded URLs, queries and double-encoded data.
  if (
    /[\\:@?%#=&;]|\/\//u.test(path) ||
    /(?:^|[^\p{L}\p{N}])(?:log|sign)[-_ ](?:in|up|out)(?:$|[^\p{L}\p{N}])/iu.test(path)
  )
    return;
  if (
    path
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .some((word) => sensitiveRoute.has(word))
  )
    return;
  const parts = path
    .replace(/\.(?:html?|php|aspx?|jsp|pdf|md|json|xml)$/iu, "")
    .split("/")
    .filter((part) => !opaque(part));
  if (parts.some((part) => embeddedHost.test(part.replace(/\.js$/iu, "")))) return;
  return parts;
}
