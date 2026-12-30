import type { ManagerBookmark } from "../lib/bookmarks/search";

// Only these browser-owned hosts have a defined role. Never look at
// inspection targets, a fragment, the tab title, or a nested origin.
function chromeTool(host: string): string[] | undefined {
  switch (host) {
    case "flags":
      return ["Chrome flags", "Browser settings"];
    case "inspect":
    case "devtools":
    case "serviceworker-internals":
    case "tracing":
      return ["Developer tools", "Chrome diagnostics"];
    case "net-internals":
    case "net-export":
    case "webrtc-internals":
      return ["Network diagnostics", "Developer tools"];
  }
  return;
}

// A numeric host says nothing about the service listening on it. Accept
// only a short, explicitly named role, never arbitrary tokens as keywords.
// The generated labels are search-only and never seed personal topics.
function applicationRole(title: string): string[] {
  if (
    title.length <= 64 &&
    /^[\p{L}\p{M}\p{N} -]+$/u.test(title) &&
    !/\b(?:secret|token|password|passcode|credential|bearer|auth|key|private)\b/iu.test(title)
  ) {
    const label = title.trim().replace(/ +/gu, " ");
    if (/(?:^| )api$/iu.test(label))
      return ["API", "Application programming interface", "IP address"];
    if (/(?:^| )front[ -]?end$/iu.test(label))
      return ["Frontend", "Front end", "Web interface", "IP address"];
    if (/(?:^| )back[ -]?end$/iu.test(label))
      return ["Backend", "Back end", "Server side", "IP address"];
  }
  return ["IP address"];
}

function ipv4Hints(host: string, title: string): string[] | undefined {
  const [first = 0, second = 0] = host.split(".").map(Number);
  if (
    first === 10 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31)
  )
    return ["Private network", "Intranet"];
  if (first === 0 || first === 127 || (first === 169 && second === 254)) return;
  if ((first === 100 && second >= 64 && second <= 127) || first >= 224) return ["IP address"];
  return applicationRole(title);
}

export function resourceHints(
  bookmark: Pick<ManagerBookmark, "url" | "title">,
): string[] | undefined {
  if (bookmark.url.length > 2048) return;
  let url: URL;
  try {
    url = new URL(bookmark.url);
  } catch {
    return;
  }
  if (url.username || url.password) return;
  const host = url.hostname;
  switch (url.protocol) {
    case "file:":
      return ["Local files"];
    case "filesystem:":
      return ["Browser storage"];
    case "chrome:":
      return url.port ? undefined : chromeTool(host);
    case "http:":
    case "https:":
      if (host === "localhost" || host.endsWith(".localhost"))
        return ["Local server", "Local development"];
      // URL canonicalizes IPv4 literals (including shortened spellings).
      if (!/^(?:\d{1,3}\.){3}\d{1,3}$/u.test(host)) return;
      return ipv4Hints(host, bookmark.title);
  }
  return;
}
