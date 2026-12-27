import { expect, it } from "vitest";
import { tokenize } from "../../shared/bookmarks";
import { singleSignals } from "./single-signals";

const read = (path: string, title = "React tutorial") =>
  singleSignals({ url: "https://www.Docs.Docker.dev" + path, title })!;
const terms = (text: string) => new Set(tokenize(text));

it("keeps independent field evidence in the same normalized form as bookmark search", () => {
  expect(
    read(
      "/docs/DESIGN-tools/docker.html?q=payroll#recruiting",
      "Ｄｅｓｉｇｎ & React tutorials React",
    ),
  ).toEqual({
    title: terms("design React tutorials"),
    path: terms("docs design tools docker"),
    host: terms("docs docker"),
    domain: "docs.docker.dev",
  });
});

it("omits suffixes, generic host labels, opaque tenants, and port numbers", () => {
  expect(singleSignals({ url: "https://www.dev.Docker.co.uk.:8443/docs", title: "" })).toEqual({
    title: new Set(),
    path: terms("docs"),
    host: terms("docker"),
    domain: "dev.docker.co.uk",
  });
  const url = "https://www.x7B6v9PZ3Tk9r1.dev.react.com";
  const result = singleSignals({ url, title: "" })!;
  expect(result.host).toEqual(terms("react"));
  expect(result.domain).toBe("x7b6v9pz3tk9r1.dev.react.com");
});

it("uses shared multilingual segmentation and ignores pure numbers", () => {
  const title = "京都旅行ガイド ２０２６ هندسة डिज़ाइन";
  const path = "日本語/旅行/مكتبة/तकनीक";
  expect(read("/" + encodeURI(path) + "/456", title)).toMatchObject({
    title: terms("京都旅行ガイド هندسة डिज़ाइन"),
    path: terms(path),
  });
});

it.each([
  "javascript:alert(1)",
  "chrome://bookmarks",
  "file:///Users/example/docs",
  "not a URL",
  "https://localhost/a",
  "http://intranet/a",
  "https://printer.local/a",
  "https://[::1]/docs",
  "http://10.1.2.3/x",
  "https://reader:password@public.example.org/docs",
  "https://public.example.org/" + "x".repeat(2048),
])("does not classify an ineligible address %#", (url) => {
  expect(singleSignals({ url, title: "docker" })).toBeUndefined();
});

it.each([
  "/log-in/private-name",
  "/login/alice",
  "/auth/code",
  "/sign_in/personal",
  "/account/reset/password",
  "/reset-password/dontuse",
  "/access-token/privatekey",
  "/oauth2/callback/identifier",
  "/sessions/alice",
  "/%72eset/dontuse",
  "/user%40example.org/files",
  "/email%2540example.org",
  "/redirect/https%3A%2F%2Fsecret.example.org%2Fpersonal",
  "/docs/https://private.test/secret",
  "/view//secret.example.org/personal",
  "/docs/secret.example.org/owner",
  "/article%3Fowner=caroline",
  "/safe%23internal",
  "/docs/%zz-invalid",
  "/docs/%ff",
])("rejects sensitive or malformed path evidence in %s without losing safe fields", (path) => {
  expect(read(path)).toMatchObject({
    title: terms("React tutorial"),
    host: terms("docs docker"),
    path: new Set(),
  });
});

it.each([
  "3e6e73e3-450f-4e13-a90b-abcd1234f3ac",
  "f00dba5ebeefdead",
  "Ab3_x7B6v9PZ3Tk9r1",
  "eyJhbGciOiJFUzI1NiJ9.eyJ1c2VyIjoiYWxpY2UifQ.opaque",
  "QWxhZGRpbjpvcGVuIHNlc2FtZQ",
  "123456789",
  "ab39287344cd112",
])("drops an opaque token before splitting it into individual words %#", (opaque) => {
  const result = read("/docker/" + opaque + "/tutorial", "Design " + opaque + " books");
  expect(result.path).toEqual(terms("docker tutorial"));
  expect(result.title).toEqual(terms("Design books"));
});

it.each([
  "http://private.local/login/alice?token=word",
  "//printer.lan/audit",
  "file:///Users/Person/secret",
  "localhost:8000/secrets",
  "192.168.0.1/records",
  "finance.internal",
  "me@example.net",
  "https%3A%2F%2Fsecret.example.org%2Fprivate",
  "mailto:private@example.org",
])("does not extract words from a URL-shaped or personal title %#", (title) => {
  expect(read("/docker", title).title).toEqual(new Set());
});

it("omits links, emails and query fragments embedded in a descriptive title", () => {
  const result = read(
    "/2025/design.php?keywords=health#medicine",
    "Docker https://intranet.local/home name@example.org ?q=private #confidential Tutorial",
  );
  expect(result.title).toEqual(terms("docker tutorial"));
  expect(result.path).toEqual(terms("design"));
});

it("bounds work and skips truncated identifiers in oversized fields", () => {
  const result = read(
    "/" + "guide/".repeat(200),
    "Docker " + " ".repeat(245) + "accountname@example.org " + "react ".repeat(10_000),
  );
  expect(result.title).toEqual(terms("docker"));
  expect(result.path).toEqual(terms("guide"));
});

it("filters generic tokens inside compound host labels and keeps ordinary title punctuation", () => {
  const result = singleSignals({
    url: "https://www2.dev-react.docs.example.com/",
    title: "Docker or React?",
  });
  expect(result?.host).toEqual(terms("react docs example"));
  expect(result?.title).toEqual(terms("docker react"));
});

it("drops a private URL used as a title even if a path contains spaces", () => {
  for (const title of [
    "file:///Users/Example/Tax Records",
    "https://intranet.local/private/Customer Details",
    "\\\\server\\Home\\Personal Notes",
  ]) {
    expect(read("/design", title).title).toEqual(new Set());
  }
});

it("drops segmented high-entropy keys and sensitive routes without retaining fragments", () => {
  expect(read("/docs/aB3Cd_9EFgh-84zXT-xP/tutorial").path).toEqual(terms("docs tutorial"));
  for (const path of [
    "/verify-email/personal",
    "/auth0/personal",
    "/sessionId/confidential",
    "/verification/confidential",
    "/keys/personal",
  ]) {
    expect(read(path).path).toEqual(new Set());
  }
});

it("caps unique terms after filtering", () => {
  const slug = Array.from({ length: 100 }, (_, i) => "item" + i).join("/");
  expect(read("/" + slug).path.size).toBe(32);
});

it("does not confuse design-in or a short subject like k8s with account paths or keys", () => {
  expect(read("/design-in-react/introduction-to-k8s-docker").path).toEqual(
    terms("design in react introduction to k8s docker"),
  );
});
