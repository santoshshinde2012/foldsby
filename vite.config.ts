import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import ts from "typescript";
import { defineConfig, type Plugin } from "vite";
import pkg from "./package.json" with { type: "json" };
const src = resolve(__dirname, "src");
const icons = {
  "16": "icons/icon-16.png",
  "32": "icons/icon-32.png",
  "48": "icons/icon-48.png",
  "128": "icons/icon-128.png",
};

const manifest = {
  manifest_version: 3,
  minimum_chrome_version: "116",
  version: pkg.version,
  name: "__MSG_bookmarks_local_title__",
  short_name: "__MSG_bookmarks_local_brand__",
  description: "__MSG_bookmarks_local_description__",
  default_locale: "en",
  icons,
  action: { default_title: "__MSG_bookmarks_local_title__", default_icon: icons },
  background: { service_worker: "worker.js", type: "module" },
  permissions: ["bookmarks", "storage", "scripting", "sidePanel", "contextMenus"],
  optional_host_permissions: ["https://*/*", "http://*/*"],
  omnibox: { keyword: "fb" },
  side_panel: { default_path: "src/bookmarks-local/index.html" },
  commands: {
    "open-library": {
      // Chrome can leave Ctrl/Command+Shift+L unbound on a fresh profile.
      suggested_key: { default: "Alt+Shift+F" },
      description: "__MSG_command_open_library__",
    },
    "open-side-panel": {
      suggested_key: { default: "Ctrl+Shift+Y", mac: "Command+Shift+Y" },
      description: "__MSG_command_open_side_panel__",
    },
  },
  // Ctrl+D belongs to Chrome. It grants no activeTab gesture to extensions.
  // Inject once, only when the user has granted optional site access and the
  // active HTTP(S) URL matches an eligible new save.
  content_security_policy: {
    extension_pages: [
      "default-src 'none'",
      "script-src 'self'",
      "worker-src 'self'",
      "style-src 'self'",
      "img-src 'self'",
      "font-src 'self'",
      "object-src 'none'",
      "connect-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join("; "),
  },
} satisfies chrome.runtime.ManifestV3;

// CSP enforces the network boundary. Also reject accidental client imports
// and calls at build time, including Chrome's model API which can download a
// model outside fetch. Inspect emitted code so unused helpers in manager.ts
// don't prevent reuse of its native tree reader.
const forbiddenApis = new Set([
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "WebTransport",
  "EventSource",
  "sendBeacon",
  "RTCPeerConnection",
  "LanguageModel",
  "LanguageDetector",
  "Translator",
  "Summarizer",
  "Writer",
  "Rewriter",
  "Proofreader",
]);
function bookmarkBundle(): Plugin {
  return {
    name: "foldsby:offline",
    enforce: "post",
    buildStart() {
      this.emitFile({ type: "asset", fileName: "manifest.json", source: JSON.stringify(manifest) });
      for (const locale of readdirSync(resolve(__dirname, "locales"), { withFileTypes: true })) {
        if (!locale.isDirectory()) continue;
        const name = locale.name + "/messages.json";
        const path = resolve(__dirname, "locales", name);
        this.addWatchFile(path);
        this.emitFile({
          type: "asset",
          fileName: "_locales/" + name,
          source: JSON.stringify(JSON.parse(readFileSync(path, "utf8"))),
        });
      }
      const license = resolve(src, "ui/fonts/OFL.txt");
      this.addWatchFile(license);
      this.emitFile({ type: "asset", fileName: "fonts/OFL.txt", source: readFileSync(license) });
      for (const fileName of Object.values(icons)) {
        const path = resolve(__dirname, fileName);
        this.addWatchFile(path);
        this.emitFile({ type: "asset", fileName, source: readFileSync(path) });
      }
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        const visit = (node: ts.Node): void => {
          if (
            (ts.isIdentifier(node) ||
              (ts.isStringLiteralLike(node) && ts.isElementAccessExpression(node.parent))) &&
            forbiddenApis.has(node.text)
          ) {
            this.error(`Forbidden API in ${file.fileName}: ${node.text}`);
          }
          ts.forEachChild(node, visit);
        };
        visit(
          ts.createSourceFile(
            file.fileName,
            file.code,
            ts.ScriptTarget.Latest,
            true,
            ts.ScriptKind.JS,
          ),
        );
      }
    },
  };
}

export default defineConfig({
  envDir: false,
  publicDir: false,
  resolve: { alias: { "@": src } },
  plugins: [react(), bookmarkBundle()],
  build: {
    outDir: "dist",
    target: "chrome116",
    modulePreload: false,
    rollupOptions: {
      input: {
        bookmarks: resolve(src, "bookmarks-local/index.html"),
        worker: resolve(src, "bookmarks-local/worker.ts"),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
});
