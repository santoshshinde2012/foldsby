import { relative, resolve, sep } from "node:path";
import { expect, it } from "vitest";
import ts from "typescript";

const root = resolve("src");
const config = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
const key = (file: string) => relative(root, file).split(sep).join("/");
const files = ts.sys.readDirectory(
  root,
  [".ts", ".tsx"],
  ["**/*.test.ts", "**/*.test.tsx", "**/*.d.ts"],
);

// Bind the project's own declarations. A local variable named "document"
// is harmless, while an unbound use of the DOM global is a dependency.
const sources = ts.createProgram({
  rootNames: files,
  options: { ...options, noLib: true, noResolve: true, types: [] },
});
const checker = sources.getTypeChecker();

const browser = new Set([
  "chrome",
  "window",
  "self",
  "location",
  "history",
  "document",
  "navigator",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "Worker",
  "caches",
  "indexedDB",
  "localStorage",
  "sessionStorage",
  "globalThis",
]);

// Catalog entries have a field called "chrome". The only live extension
// API the policies may reach is message and locale lookup in the adapter.
function browserReference(node: ts.Identifier, id: string) {
  if (!browser.has(node.text)) return false;
  if (checker.getSymbolAtLocation(node)?.declarations?.length) return false;
  const parent = node.parent;
  if (
    (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) &&
    parent.name === node
  )
    return false;
  if (id === "i18n/runtime.ts" && node.text === "globalThis") {
    if (ts.isAsExpression(parent) && ts.isParenthesizedExpression(parent.parent)) {
      const lookup = parent.parent.parent;
      if (
        ts.isElementAccessExpression(lookup) &&
        ts.isIdentifier(lookup.argumentExpression) &&
        lookup.argumentExpression.text === "TEST_MESSAGE_SOURCE"
      )
        return false;
    }
    if (
      ts.isPropertyAccessExpression(parent) &&
      parent.name.text === "chrome" &&
      ts.isPropertyAccessExpression(parent.parent) &&
      parent.parent.name.text === "i18n"
    )
      return false;
  }
  return true;
}

// Resolve aliases and index modules with the project's compiler options.
// An import type is a structural dependency, but it cannot load a browser
// adapter or complete an initialization cycle.
function inspect(file: string) {
  const id = key(file);
  const source = sources.getSourceFile(file)!;
  const all = new Set<string>(),
    runtime = new Set<string>(),
    effects = new Set<string>();
  function link(spec: ts.Node | undefined, typeOnly = false) {
    if (!spec || !ts.isStringLiteralLike(spec)) return;
    let target = spec.text;
    if (target.startsWith(".") || target.startsWith("@/")) {
      if (target.endsWith(".css")) return;
      // These Vite inline imports are binary font data, not runtime modules.
      if (
        target === "../../ui/fonts/geist-latin.woff2?inline" ||
        target === "../../ui/fonts/geist-latin-ext.woff2?inline"
      )
        return;
      const resolved = ts.resolveModuleName(target, file, options, ts.sys).resolvedModule;
      if (!resolved) throw new Error(`Unresolved import in ${id}: ${target}`);
      target = key(resolved.resolvedFileName);
    }
    all.add(target);
    if (!typeOnly) runtime.add(target);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const clause = ts.isImportDeclaration(node) ? node.importClause : node;
      const named =
        clause &&
        (ts.isExportDeclaration(clause)
          ? clause.exportClause
          : !clause.name && clause.namedBindings);
      const items =
        named && (ts.isNamedImports(named) || ts.isNamedExports(named))
          ? named.elements
          : undefined;
      link(
        node.moduleSpecifier,
        clause?.isTypeOnly || (!!items?.length && items.every((item) => item.isTypeOnly)),
      );
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      link(node.arguments[0]);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      link(node.argument.literal, true);
    }
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && browserReference(node, id)) effects.add(node.text);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { all, runtime, effects };
}

const graph = new Map(files.map((file) => [key(file), inspect(file)]));
const react = (path: string) => /^(?:react|react-dom)(?:$|\/)/.test(path);
const view = (path: string) => react(path) || path.endsWith(".tsx");

// Return an actionable import path to indirect violations, including ones
// introduced by a barrel re-export or a dynamic import.
function paths(roots: string[], reject: (id: string) => boolean) {
  const violations: string[] = [];
  const seen = new Set<string>();
  function walk(path: string[], id: string) {
    if (seen.has(id)) return;
    seen.add(id);
    const next = [...path, id];
    if (reject(id)) {
      violations.push(next.join(" → "));
      return;
    }
    for (const dependency of graph.get(id)?.runtime ?? []) walk(next, dependency);
  }
  for (const id of roots) {
    if (!graph.has(id)) throw new Error("Missing entry point " + id);
    walk([], id);
  }
  return violations;
}

const decisions = ["rank", "approval", "observe", "eligibility"].map(
  (name) => "bookmarks-local/suggestions/" + name + ".ts",
);
it.each(decisions)("%s has no direct dependency on browser globals or views", (id) => {
  const module = graph.get(id)!;
  expect([...module.effects]).toEqual([]);
  expect(
    [...module.all].filter(
      (dep) => view(dep) || /\/(?:page-card|page-review|toolbar)\.ts$/.test(dep),
    ),
  ).toEqual([]);
});

it("keeps the shared vocabulary, localization and design tokens independent of product features", () => {
  const violations: string[] = [];
  for (const [id, module] of graph) {
    for (const dep of module.all) {
      if (
        /^(shared|i18n|tokens)\//.test(id) &&
        (view(dep) || /^(bookmarks-local|bookmarks|lib|components|ui)\//.test(dep))
      )
        violations.push(id + " → " + dep);
    }
  }
  expect(violations).toEqual([]);
});

it("keeps the library and reusable components independent of application modules", () => {
  const violations: string[] = [];
  for (const [id, module] of graph) {
    if (!/^(lib|components|ui)\//.test(id)) continue;
    for (const dep of module.all) {
      if (
        /^(bookmarks-local|bookmarks)\//.test(dep) ||
        (id.startsWith("lib/bookmarks/") && view(dep))
      )
        violations.push(id + " → " + dep);
    }
  }
  expect(violations).toEqual([]);
});

it("keeps the background worker independent of React and extension views", () => {
  expect(paths(["bookmarks-local/worker.ts"], view)).toEqual([]);
});

it("keeps search, folder analysis, planning and filing free of browser and storage adapters", () => {
  const roots = [
    ...decisions,
    ...[...graph.keys()].filter((id) => /^(shared|tokens)\//.test(id)),
    "bookmarks-local/suggestions/filing.ts",
    "bookmarks-local/suggestions.ts",
    "bookmarks-local/related.ts",
    "bookmarks-local/library-sort.ts",
    "bookmarks-local/folders/analysis.ts",
    "bookmarks-local/folders/collection-analysis.ts",
    "bookmarks-local/folders/cleanup-plan.ts",
    "bookmarks-local/folders/cleanup-buckets.ts",
    "lib/bookmarks/search.ts",
    "lib/bookmarks/dupes.ts",
    "lib/bookmarks/backup-remap.ts",
  ];
  expect(paths(roots, (id) => view(id) || !!graph.get(id)?.effects.size)).toEqual([]);
});

it("has no cycles in the source runtime import graph", () => {
  const visited = new Set<string>(),
    active = new Set<string>(),
    cycles: string[] = [];
  function visit(id: string) {
    if (active.has(id)) {
      const path = [...active];
      cycles.push([...path.slice(path.indexOf(id)), id].join(" → "));
      return;
    }
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const dep of graph.get(id)?.runtime ?? []) visit(dep);
    active.delete(id);
  }
  for (const file of graph.keys()) visit(file);
  expect(cycles).toEqual([]);
});
