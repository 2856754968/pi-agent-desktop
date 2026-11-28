import test from "node:test";
import assert from "node:assert/strict";

const loadSubject = () => import("./message-keys.ts");

const user = { role: "user" };
const assistant = { role: "assistant" };

test("a pending message keeps its key once its entry id arrives", async () => {
  const { createMessageKeyTracker, assignMessageKeys } = await loadSubject();
  const tracker = createMessageKeyTracker();
  const before = assignMessageKeys(tracker, [user, assistant, user], ["a", "b"]);
  assert.deepEqual(before.slice(0, 2), ["a", "b"]);
  const streamed = assignMessageKeys(tracker, [user, assistant, user, assistant], ["a", "b"]);
  assert.equal(streamed[2], before[2]);
  const reloaded = assignMessageKeys(tracker, [user, assistant, user, assistant], ["a", "b", "c", "d"]);
  assert.deepEqual(reloaded, streamed);
  // and stays stable on later renders
  assert.deepEqual(assignMessageKeys(tracker, [user, assistant, user, assistant], ["a", "b", "c", "d"]), streamed);
});

test("a different role at the same position does not inherit the key", async () => {
  const { createMessageKeyTracker, assignMessageKeys } = await loadSubject();
  const tracker = createMessageKeyTracker();
  const [pendingKey] = assignMessageKeys(tracker, [user], []);
  const [key] = assignMessageKeys(tracker, [assistant], ["x"]);
  assert.equal(key, "x");
  assert.notEqual(key, pendingKey);
});

test("keys stay unique when a local key has been handed over", async () => {
  const { createMessageKeyTracker, assignMessageKeys } = await loadSubject();
  const tracker = createMessageKeyTracker();
  assignMessageKeys(tracker, [user], []);
  assignMessageKeys(tracker, [user], ["a"]);
  // the same position pending again (e.g. after switching branch) gets a fresh key
  assignMessageKeys(tracker, [user], []);
  assignMessageKeys(tracker, [user], ["b"]);
  const keys = assignMessageKeys(tracker, [user, user], ["a", "b"]);
  assert.equal(new Set(keys).size, 2);
});

// #1746: a user message sent during the run gets its entry id from the
// wrapper's `user_message_entry`, which follows its `message_end`; only for its
// New session, so its key stays live.
test("a delivered user message takes the entry id the wrapper names right after it", async () => {
  const { withLiveUserEntryId } = await loadSubject();
  const bubble = { role: "user", content: "same", timestamp: 1 };
  const delivered = { role: "user", content: "same", timestamp: 2 };
  const ids = withLiveUserEntryId(new Map(), { timestamp: 2, messages: [bubble, delivered] }, { type: "user_message_entry", entryId: "e1", timestamp: 2 });
  assert.equal(ids.get(bubble), "e1");
  assert.equal(ids.get(delivered), "e1");

  // A second prompt with the same text is another object: it waits for its own entry.
  const again = { role: "user", content: "same", timestamp: 3 };
  assert.equal(ids.get(again), undefined);
  const both = withLiveUserEntryId(ids, { timestamp: 3, messages: [again] }, { type: "user_message_entry", entryId: "e2", timestamp: 3 });
  assert.equal(both.get(again), "e2");
  assert.equal(both.get(bubble), "e1");

  // An entry for a message_end the chat did not show, or none at all, names nothing.
  const unseen = { role: "user", content: "x", timestamp: 4 };
  assert.equal(withLiveUserEntryId(both, { timestamp: 4, messages: [unseen] }, { type: "user_message_entry", entryId: "e3", timestamp: 5 }), both);
  assert.equal(withLiveUserEntryId(both, null, { type: "user_message_entry", entryId: "e3", timestamp: 5 }), both);
  assert.equal(withLiveUserEntryId(both, { timestamp: 4, messages: [unseen] }, { type: "user_message_entry", timestamp: 4 }), both);

});
