import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("./AppShell.tsx", import.meta.url), "utf8");
const start = source.indexOf("  const handleSelectSideChat = useCallback(");
const end = source.indexOf("  // `/side`", start);
assert.ok(start >= 0 && end > start);
const handler = stripTypeScriptTypes(source.slice(start, end));

const parent = { id: "main-a", name: "Deploy notes" };
const side = { id: "side-a", relation: { kind: "side", parentSessionId: parent.id } };

function pick(session, { familyRootId, catalog = [parent] } = {}) {
  const calls = { selected: [], opened: [], target: null, catalog };
  const scope = {
    useCallback: (callback) => callback,
    familyRootId,
    sessionCatalog: catalog,
    setSessionCatalog: (update) => { calls.catalog = update(calls.catalog); },
    setSearchTarget: (target) => { calls.target = target; },
    handleSelectSession: (item) => calls.selected.push(item.id),
    openSideTab: (id, owner) => calls.opened.push([id, owner]),
  };
  vm.runInNewContext(`${handler}\nhandleSelectSideChat`, scope)(session, "entry", 2);
  return calls;
}

test("a search hit selects the parent, opens its side tab, and scrolls to the matching block", () => {
  const calls = pick(side, { familyRootId: "main-b" });
  assert.deepEqual(calls.selected, ["main-a"]);
  assert.deepEqual(calls.opened, [["side-a", "main-a"]]);
  assert.deepEqual({ ...calls.target }, { sessionId: "side-a", entryId: "entry", blockIndex: 2 });
  assert.deepEqual([...calls.catalog], [parent, side]);
});

test("a search hit in the active family opens its side tab without reselecting the parent", () => {
  const calls = pick(side, { familyRootId: parent.id, catalog: [parent, side] });
  assert.deepEqual(calls.selected, []);
  assert.deepEqual(calls.opened, [["side-a", "main-a"]]);
  assert.deepEqual(calls.catalog, [parent, side]);
});

test("an ordinary hit or a side chat without a known parent does not open a side tab", () => {
  for (const calls of [pick(parent), pick(side, { catalog: [side] })]) {
    assert.deepEqual(calls.selected, []);
    assert.deepEqual(calls.opened, []);
    assert.equal(calls.target, null);
  }
});
