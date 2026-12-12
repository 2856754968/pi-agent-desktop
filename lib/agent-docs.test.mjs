import assert from "node:assert/strict";
import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Agent-facing notes name files by path. A path that no longer exists sends the
// next reader to nothing, so a rename or a deletion fixes the notes with it.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const notes = ["AGENTS.md", "CONTEXT.md", "CONTRIBUTING.md"]
  .concat(existsSync(join(root, "docs/agents")) ? readdirSync(join(root, "docs/agents")).map((name) => `docs/agents/${name}`) : [])
  .filter((path) => path.endsWith(".md") && existsSync(join(root, path)));
const REPO_PATH = /`((?:app|bin|components|docs|e2e|examples|hooks|lib|public)\/[^`\s]+?)`/g;

test("every repo path an agent note names exists", () => {
  const missing = [];
  for (const note of notes) {
    const text = readFileSync(join(root, note), "utf8");
    for (const [, raw] of text.matchAll(REPO_PATH)) {
      const path = raw.replace(/:\d+$/, "").replace(/[),.;]+$/, "");
      // AGENTS explicitly records this removal to prevent its reintroduction.
      if (note === "AGENTS.md" && path === "lib/startup-preferences.ts" && text.includes("`lib/startup-preferences.ts` stays deleted")) continue;
      const found = /[*?]/.test(path) ? globSync(path, { cwd: root }).length > 0 : existsSync(join(root, path));
      if (!found) missing.push(`${note}: ${path}`);
    }
  }
  assert.deepEqual(missing, []);
});
