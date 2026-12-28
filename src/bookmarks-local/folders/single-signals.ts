import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { tokenize } from "../../shared/bookmarks";
import { eligibleSaveUrl } from "../suggestions/eligibility";

export interface SingleSignals {
  title: ReadonlySet<string>;
  path: ReadonlySet<string>;
  host: ReadonlySet<string>;
  domain: string;
  homepage?: true;
  redactedPath?: true;
}

const genericHost = /^(?:www\d*|dev|com|co|net|org|gov|edu|io|app|web|info)$/iu;
const sensitiveRoute = new Set(
  (
    "login logout signin signout signup auth auth0 authenticate authorization oauth oauth2 sso callback redirect " +
    "reset resetpassword password passwordreset recover recovery account accounts profile profiles session sessionid sessions " +
    "private token tokens accesstoken refreshtoken idtoken access secret secrets credentials key keys apikey verify verification invite confirm"
  ).split(" "),
);
const embeddedHost = /\.[\p{L}]{2,}(?:$|[^\p{L}])/u;

// Reject an entire identifier before tokenization can turn an opaque ID
// into a handful of plausible short words. Keep topic labels like k8s.
function opaque(chunk: string): boolean {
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

function words(parts: string[], host = false) {
  const result = new Set<string>();
  for (const token of tokenize(parts.join(" "))) {
    if (host && genericHost.test(token)) continue;
    if (/\p{L}/u.test(token) && token.length <= 32) result.add(token);
    if (result.size === 32) break;
  }
  return result;
}

function titleParts(title: string) {
  // Don't cut off the @, query or domain of a partially read address.
  const head = title.length > 256 ? title.slice(0, 256).replace(/\S+$/u, "") : title;
  const text = head.normalize("NFKC").trim();
  if (/^(?:[\w+.-]+:[/\\]|[/\\]{2}|(?:javascript|data|mailto):)/iu.test(text)) return [];
  return text
    .split(/\s+/u)
    .map((chunk) => chunk.replace(/\?$/u, ""))
    .filter(
      (chunk) =>
        !/[\\/@?%#=]|:\d|^(?:localhost|mailto:|javascript:|data:)/iu.test(chunk) &&
        !embeddedHost.test(chunk.replace(/\.js$/iu, "")) &&
        !opaque(chunk),
    );
}

function pathParts(pathname: string) {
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

export function singleSignals(
  bm: Pick<ManagerBookmark, "title" | "url">,
): SingleSignals | undefined {
  if (!eligibleSaveUrl(bm.url)) return;
  const url = new URL(bm.url);
  const domain = url.hostname.replace(/^www\./u, "").replace(/\.$/u, "");
  const labels = domain.split(".").slice(0, -1);
  const path = pathParts(url.pathname);
  const parts = titleParts(bm.title);
  const title = words(parts);
  // Search ignores the HTML extension. In a clean title a standalone
  // markup language can disambiguate a template from a document.
  if (parts.some((part) => /^html$/iu.test(part))) title.add("html");
  return {
    domain,
    title,
    ...(url.href === url.origin + "/" ? { homepage: true } : {}),
    ...(path ? {} : { redactedPath: true }),
    path: words(path ?? []),
    host: words(
      labels.filter((label) => !label.startsWith("xn--") && !opaque(label)),
      true,
    ),
  };
}
