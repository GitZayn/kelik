import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

// Regression (3.20.13): an unescaped quote in editor/ui/admin.js made
// `kelik editor` serve a white page. Every shipped browser JS file must parse.
describe("shipped browser JS parses", () => {
  const dirs = ["editor/ui", "studio"];
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
      it(`${dir}/${file}`, () => {
        // Studio files are ES modules; drop import/export lines so the
        // classic-script parser can still catch syntax errors in the body.
        const code = readFileSync(join(dir, file), "utf8")
          .replace(/^\s*import\s+(?:[\s\S]*?\sfrom\s+)?["\'][^"\']*["\'];?\s*$/gm, "")
          .replace(/^\s*export\s+(?=(const|let|var|function|class|async)\b)/gm, "")
          .replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, "")
          .replace(/^\s*export\s+default\s+/gm, "");
        expect(() => new vm.Script(code, { filename: file })).not.toThrow();
      });
    }
  }
});
