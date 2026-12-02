import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createComposerSubmissionId, sendComposerCommand } = await jiti.import("./composer-delivery.ts");
const { isComposerSubmissionId, readComposerReceipt, recordComposerReceipt } = await jiti.import("./composer-receipts.ts");

for (const [type, receipt] of [["prompt", "accepted"], ["queue_composer", "rejected"]]) {
  test(`recovers the ${type} outcome after losing the POST response without sending twice`, async (t) => {
    const id = createComposerSubmissionId();
    assert.ok(isComposerSubmissionId(id));
    const sessionId = "test-session";
    const requests = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      requests.push([url, options.method ?? "GET"]);
      if (options.method === "POST") {
        assert.deepEqual(JSON.parse(options.body), { type, message: "hello", composerSubmissionId: id });
        recordComposerReceipt(sessionId, id, receipt);
        throw new TypeError("connection lost");
      }
      assert.equal(readComposerReceipt("other-session", id), null);
      return Response.json({ receipt: readComposerReceipt(sessionId, id) });
    });

    let confirming = 0;
    const result = await sendComposerCommand(sessionId, id, { type, message: "hello" }, () => confirming++, () => true);
    assert.deepEqual(result, { outcome: receipt });
    assert.equal(confirming, 1);
    assert.deepEqual(requests, [
      ["/api/agent/test-session", "POST"],
      [`/api/agent/test-session?composerReceipt=${id}`, "GET"],
    ]);
  });
}

test("an explicit rejection can restore the draft without polling", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Queue full", accepted: false }, { status: 500 }));
  const result = await sendComposerCommand("test-session", createComposerSubmissionId(), { type: "queue_composer" },
    () => assert.fail("a rejected request does not require confirmation"), () => true);
  assert.equal(result.outcome, "rejected");
  assert.equal(result.error?.message, "Queue full");
  assert.equal(fetch.mock.callCount(), 1);
});

test("an inconclusive HTTP response stays unconfirmed with the original command sent once", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    new Response("Proxy error", { status: 502 }));
  let current = true;
  const result = await sendComposerCommand("test-session", createComposerSubmissionId(), { type: "prompt" },
    () => { current = false; }, () => current);
  assert.deepEqual(result, { outcome: "unconfirmed" });
  assert.equal(fetch.mock.callCount(), 1);
});
