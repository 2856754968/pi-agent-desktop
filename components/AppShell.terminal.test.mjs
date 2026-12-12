import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { newTerminalTab, nextTerminalNumber, restoreTerminalTabs, terminalTabLabel } from "./terminal-tab-state.ts";

test("restored workspace tabs retain terminal identity and never request a new shell", () => {
  const first = newTerminalTab("/repo/worktree-a");
  const second = newTerminalTab("/repo/worktree-b");
  assert.notEqual(first.id, second.id);
  // Data saved before the bottom dock existed: no dock fields.
  const saved = restoreTerminalTabs(JSON.stringify({ tabs: [first, second], activeId: second.id, open: true }));
  assert.deepEqual(saved, {
    tabs: [{ ...first, restored: true }, { ...second, restored: true }],
    activeId: second.id,
    open: true,
    dockActiveId: null,
    dockOpen: false,
  });
  const docked = restoreTerminalTabs(JSON.stringify({ tabs: [first, second], activeId: null, open: false, dockActiveId: first.id, dockOpen: true }));
  assert.equal(docked.activeId, null);
  assert.equal(docked.dockActiveId, first.id);
  assert.equal(docked.dockOpen, true);
});

test("storage corruption cannot create invalid or duplicate terminal tabs", () => {
  assert.deepEqual(restoreTerminalTabs("broken"), { tabs: [], activeId: null, open: false, dockActiveId: null, dockOpen: false });
  assert.deepEqual(restoreTerminalTabs(null), { tabs: [], activeId: null, open: false, dockActiveId: null, dockOpen: false });
  const tab = newTerminalTab("/repo");
  const saved = restoreTerminalTabs(JSON.stringify({
    tabs: [null, {}, tab, tab, { ...tab, id: "../../bad" }, { ...tab, cwd: null }],
    activeId: "missing",
    dockActiveId: "missing",
  }));
  assert.deepEqual(saved, { tabs: [{ ...tab, restored: true }], activeId: null, open: false, dockActiveId: null, dockOpen: false });
});

test("a move between the right panel and the dock relocates a DOM node, never the React tree", () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const shell = read("./AppShell.tsx");
  // Moving the terminal mount must leave the extension tab renderer in the panel.
  assert.match(shell, /<LongLivedUiTab key=\{activeLongLivedTab\.id\} feed=\{longLivedUiFeed\}/);
  assert.match(shell, /const showTerminalToggle = terminalsRestored &&/);
  // One place renders the panels; a second one would remount them (and could start a shell).
  assert.equal(shell.match(/<TerminalPanel$/gm)?.length, 1);
  assert.match(shell, /<TerminalHost key=\{tab\.id\} slot=\{terminalsAtBottom \? dockTerminalSlot : panelTerminalSlot\}/);
  assert.match(read("./TerminalHost.tsx"), /createPortal\(children, host\)/);
  // The mobile layout never docks and offers no button that would change the saved choice.
  assert.match(shell, /const terminalsAtBottom = terminalPosition === "bottom" && !isMobile;/);
  assert.match(shell, /onPositionChange=\{isMobile \? undefined : handleMoveTerminals\}/);
});

test("the dock is inside the center column, below the chat and the pages over it", () => {
  const shell = readFileSync(new URL("./AppShell.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const content = shell.indexOf('className="center-content"');
  const dock = shell.indexOf("<TerminalDock\n");
  assert.ok(content > shell.indexOf("{/* Center: chat */}") && shell.indexOf("{artifactsOpen && (") > content);
  assert.ok(dock > shell.indexOf("{artifactsOpen && (") && dock < shell.indexOf("right-panel-container"));
});

test("a folder's several terminals are each restored with their own shell and number", () => {
  const first = newTerminalTab("/repo");
  const second = newTerminalTab("/repo", 2);
  const other = newTerminalTab("/elsewhere");
  const saved = restoreTerminalTabs(JSON.stringify({ tabs: [first, other, second], activeId: second.id, open: true }));
  assert.deepEqual(saved.tabs, [{ ...first, restored: true }, { ...other, restored: true }, { ...second, restored: true }]);
  assert.equal(saved.activeId, second.id);
});

test("a tab saved without a number, or with a broken one, is its folder's first", () => {
  const tab = newTerminalTab("/repo");
  const other = newTerminalTab("/elsewhere");
  const saved = restoreTerminalTabs(JSON.stringify({ tabs: [{ id: tab.id, cwd: tab.cwd }, { ...other, n: "2" }] }));
  assert.deepEqual(saved.tabs.map((restored) => restored.n), [1, 1]);
});

test("a new terminal takes the lowest number its folder has free", () => {
  const tabs = [newTerminalTab("/repo"), newTerminalTab("/repo", 3), newTerminalTab("/other", 2)];
  assert.equal(nextTerminalNumber(tabs, "/repo"), 2);
  assert.equal(nextTerminalNumber(tabs, "/other"), 1);
  assert.equal(nextTerminalNumber([], "/repo"), 1);
});

test("a terminal's label shows its number from the second on", () => {
  assert.equal(terminalTabLabel(newTerminalTab("/repo"), "repo"), "repo");
  assert.equal(terminalTabLabel(newTerminalTab("/repo", 2), "repo"), "repo (2)");
});
