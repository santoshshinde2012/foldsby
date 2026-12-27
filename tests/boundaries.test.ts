import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import ts from "typescript";

// Classification and decision policies operate on values. Browser calls
// and the UI belong at the edges, including when a new import is added.
it.each(["rank", "approval", "observe", "eligibility"])(
  "%s has no direct dependency on browser globals or views",
  (name) => {
    const path = `src/bookmarks-local/suggestions/${name}.ts`;
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const violations = new Set<string>();
    function visit(node: ts.Node) {
      if (
        ts.isIdentifier(node) &&
        ["chrome", "window", "document", "navigator", "fetch"].includes(node.text)
      )
        violations.add(node.text);
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        /react|page-card|page-review|toolbar/.test(node.moduleSpecifier.text)
      )
        violations.add(node.moduleSpecifier.text);
      ts.forEachChild(node, visit);
    }
    visit(source);
    expect([...violations]).toEqual([]);
  },
);
