import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const LAZY_PANELS = [
  "FileViewer",
  "ProjectTrustDialog",
  "SystemPromptPanel",
  "ToolDefinitionsPanel",
  "FileExplorer",
];

test("AppShell dynamically loads default-closed heavy panels without static value imports", async () => {
  const shellSource = await readFile(new URL("./AppShell.tsx", import.meta.url), "utf8");

  assert.match(shellSource, /import dynamic from "next\/dynamic";/);

  const settings = await readFile(new URL("./LazySettingsPanel.tsx", import.meta.url), "utf8");
  assert.ok(shellSource.includes("LazySettingsPanel as SettingsPanel"));
  assert.ok(settings.includes('import("./SettingsPanel")'));
  assert.doesNotMatch(shellSource, /^import (?!type ).*from "\.\/SettingsPanel";/m);

  for (const name of LAZY_PANELS) {
    const dynamicDecl = new RegExp(
      `const ${name} = dynamic\\(\\(\\) => import\\("\\./${name}"\\)\\.then\\(\\(mod\\) => mod\\.${name}\\), \\{ ssr: false \\}\\);`,
    );
    assert.match(shellSource, dynamicDecl, `${name} should be loaded via next/dynamic with ssr: false`);

    const staticValueImport = new RegExp(
      `^import\\s+(?!type\\b)[^;]*?from\\s+["']\\./${name}["'];`,
      "m",
    );
    assert.doesNotMatch(
      shellSource,
      staticValueImport,
      `${name} must not have a static value import in AppShell.tsx`,
    );
  }
});

test("the desktop terminal loads its renderer only when opened", async () => {
  const shell = await readFile(new URL("./AppShell.tsx", import.meta.url), "utf8");
  const lazy = await readFile(new URL("./LazyTerminalPanel.tsx", import.meta.url), "utf8");
  assert.ok(shell.includes("LazyTerminalPanel as TerminalPanel"));
  assert.ok(lazy.includes('import("./TerminalPanel")'));
  assert.doesNotMatch(shell, /from "\.\/TerminalPanel"/);
});
