import assert from "node:assert/strict";
import test from "node:test";
import { filterSessionsByActivity } from "./session-activity-filter.ts";

const sessions = [
  { id: "completed" },
  { id: "root" },
  { id: "other-child", relation: { kind: "side", parentSessionId: "root" } },
  { id: "blocked-child", relation: { kind: "subagent", parentSessionId: "root" } },
  { id: "active" },
  { id: "idle" },
];
const state = {
  running: new Set(["active", "blocked-child"]),
  awaitingInput: new Set(["blocked-child"]),
  unread: new Set(["completed", "active"]),
};
const visible = (filter, matchesQuery = () => true) =>
  filterSessionsByActivity(sessions, filter, state, matchesQuery).map(({ id }) => id);

test("activity filters are distinct and retain the order of visible sessions", () => {
  assert.deepEqual(visible("running"), ["active"]);
  assert.deepEqual(visible("awaitingInput"), ["root", "blocked-child"]);
  assert.deepEqual(visible("unread"), ["completed"]);
  assert.deepEqual(visible("all"), sessions.map(({ id }) => id));
});

test("a title match on a descendant keeps its parent visible without pulling in siblings", () => {
  assert.deepEqual(visible("awaitingInput", ({ id }) => id === "blocked-child"), ["root", "blocked-child"]);
  assert.deepEqual(visible("awaitingInput", ({ id }) => id === "root"), []);
});
