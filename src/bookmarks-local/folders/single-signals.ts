import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { embeddedHost, opaque, pathParts, webAddress } from "../../lib/bookmarks/topic-path";
import { tokenize } from "../../shared/bookmarks";

export interface SingleSignals {
  title: ReadonlySet<string>;
  path: ReadonlySet<string>;
  host: ReadonlySet<string>;
  domain: string;
  homepage?: true;
  redactedPath?: true;
}

const genericHost = /^(?:www\d*|dev|com|co|net|org|gov|edu|io|app|web|info)$/iu;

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

export function singleSignals(
  bm: Pick<ManagerBookmark, "title" | "url">,
): SingleSignals | undefined {
  const url = webAddress(bm.url);
  if (!url) return;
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
