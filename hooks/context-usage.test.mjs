import assert from "node:assert/strict";
import test from "node:test";
import { deferred, renderSession, sessionRead } from "./__fixtures__/agent-session-harness.mjs";

// The context meter (the hook's contextUsage) and the live active time follow the
// status reads (GET /api/agent/[id]?systemPrompt=0): one after each completed
// assistant message, one on every stream connection, and the running-state
// reconciliation's poll. The rendered hook's status reads wait here until a test
// answers them, so their order can be played out.

const source = ts.createSourceFile("useAgentSession.ts", await readFile(new URL("./useAgentSession.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
const nodes = [];
function visit(node) { nodes.push(node); ts.forEachChild(node, visit); }
visit(source);
function callback(name) {
  const node = nodes.find((node) => ts.isVariableDeclaration(node) && node.name.getText(source) === name);
  assert.ok(node, `missing ${name}`);
  return new Script(ts.transpileModule(`(${node.initializer.arguments[0].getText(source)})`, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText);
}
function setup() {
  const writes = [];
  const activeWrites = [];
  const requests = [];
  const context = createContext({
    sessionHookMountedRef: { current: true }, sessionIdRef: { current: "a" },
    promptRunIdRef: { current: 1 }, contextUsageRequestIdRef: { current: 0 }, contextUsageAppliedIdRef: { current: 0 },
    agentRunningRef: { current: true }, sdkAgentActiveRef: { current: true }, rpcPromptPendingRef: { current: true },
    sessionGenerationRef: { current: 1 }, endedSessionRef: { current: null },
    mergeQueuedMessages: (previous) => previous, seedStreamingSnapshot() {},
    setContextUsage: (value) => writes.push(value),
    setLiveTotalActiveMs: (value) => activeWrites.push({ sessionId: value.sessionId, value: value.value }), agentStatusUrl,
    fetch: (url) => { const request = Promise.withResolvers(); requests.push({ ...request, url }); return request.promise; },
    syncLiveModel() {}, setIsCompacting() {}, setAutoCompactionEnabled() {}, setQueuedMessages() {},
    normalizeQueuedMessages: (value) => value, finishPromptWithoutStream: () => { throw new Error("busy run settled"); },
  });
  context.applyLiveUsage = callback("applyLiveUsage").runInContext(context);
  context.refreshContextUsage = callback("refreshContextUsage").runInContext(context);
  context.reconcileAgentState = callback("reconcileAgentState").runInContext(context);
  const reply = (index, usage, busy = true, totalActiveMs) => requests[index].resolve(Response.json({ running: busy, state: { contextUsage: usage, totalActiveMs, isStreaming: busy, isPromptRunning: busy } }));
  return { context, writes, activeWrites, requests, reply };
}
const usage = (tokens) => ({ percent: tokens / 100, contextWindow: 10_000, tokens });
const assistant = (text) => ({ role: "assistant", content: [{ type: "text", text }] });

test("a busy reconciliation refreshes context usage without settling the run", async () => {
  const state = setup();
  const pending = state.context.reconcileAgentState("a");
  state.reply(0, usage(100));
  await pending;
  assert.deepEqual(state.writes, [usage(100)]);
  assert.equal(state.context.agentRunningRef.current, true);
  // Reconnect also reconciles extension and system prompt state.
  assert.equal(state.requests[0].url, "/api/agent/a");
});

test("a usage read also carries the live active time, keyed to its session", async (t) => {
  const state = await setup(t);
  await state.poll();
  await state.reply(0, usage(100), true, 112_900_000);
  assert.equal(state.hook.result.sessionStats.sessionId, "a");
  assert.equal(state.hook.result.sessionStats.totalActiveMs, 112_900_000);
  // A read without the field leaves the last value alone.
  await state.refresh();
  await state.reply(1, usage(200));
  assert.deepEqual(state.usage(), usage(200));
  assert.equal(state.hook.result.sessionStats.totalActiveMs, 112_900_000);
});

test("a newer assistant usage read wins over a delayed poll", async (t) => {
  const state = await setup(t);
  await state.poll();
  await state.refresh();
  await state.reply(1, usage(200));
  await state.reply(0, usage(100));
  assert.deepEqual(state.usage(), usage(200));
});

test("a failed newer read does not discard an older poll's usage", async (t) => {
  const state = await setup(t);
  await state.poll();
  await state.refresh();
  await state.fail(1);
  await state.reply(0, usage(100));
  assert.deepEqual(state.usage(), usage(100));
});

test("usage replies from an old run, another session or an unmounted hook are ignored", async (t) => {
  for (const [name, invalidate] of [
    // The run ends and the next prompt starts its own.
    ["an old run", async (state) => {
      state.server.status = () => ({ running: false });
      await state.emit({ type: "agent_settled" });
      assert.equal(state.hook.result.agentRunning, false);
      await state.hook.result.handleSend("next");
      await state.step();
      assert.equal(state.hook.result.agentRunning, true);
    }],
    // A tool change rebuilds the session under a new id.
    ["another session", async (state) => {
      state.server.commands.set_tools = () => ({ sessionId: "b" });
      state.server.commands.get_state = () => ({});
      await state.hook.result.handleToolPresetChange("default");
      await state.step();
    }],
    ["an unmounted hook", async (state) => { state.unmount(); }],
    // StrictMode's second mount: reads started before it are stale.
    ["a remount", async (state) => {
      state.server.read = () => new Promise(() => {});
      state.hook.remount();
    }],
  ]) {
    const state = await setup(t);
    await state.refresh();
    const pending = state.reads.length - 1;
    await invalidate(state);
    await state.reply(pending, usage(100));
    assert.equal(state.usage(), null, name);
    await state.teardown();
  }
});

test("failed reads preserve usage and a subsequent read can recover", async (t) => {
  const state = await setup(t);
  await state.refresh();
  await state.reply(0, usage(50));
  await state.refresh();
  await state.fail(1);
  await state.refresh();
  await state.fail(2, new TypeError("offline"));
  assert.deepEqual(state.usage(), usage(50));
  await state.refresh();
  await state.reply(3, null);
  assert.equal(state.usage(), null);
});

test("only completed assistant messages trigger an immediate usage read", async (t) => {
  const state = await setup(t);
  for (const message of [
    assistant("done"),
    { role: "toolResult", toolCallId: "call-1", toolName: "read", content: [] },
    { role: "user", content: "steer" },
    { role: "system", content: [] },
  ]) {
    const before = state.reads.length;
    await state.emit({ type: "message_end", message });
    assert.equal(state.reads.length - before, message.role === "assistant" ? 1 : 0, message.role);
  }
  assert.deepEqual(state.reads.map((read) => read.url), ["/api/agent/a?systemPrompt=0"]);
});

test("each event stream connection reads usage, since connecting resumes an idle-reaped session", () => {
  const connected = nodes.find((node) => ts.isCaseClause(node) && node.expression.getText(source) === '"connected"');
  const script = new Script(ts.transpileModule(`(() => { switch(event.type) { ${connected.getText(source)} } })()`, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText);
  for (const [sid, isStreaming] of [["a", false], ["a", true], [null, false]]) {
    const reads = [];
    script.runInNewContext({
      event: { type: "connected", sessionId: sid ?? "pending", isStreaming },
      sessionIdRef: { current: sid }, sdkAgentActiveRef: { current: false }, agentRunningRef: { current: false },
      dispatch() {}, cancelEventStreamGrace() {}, setAgentRunning() {}, setAgentPhase() {}, setToolClocks() {}, endedToolClocks: (clocks) => clocks, NO_TOOL_CLOCKS: new Map(),
      refreshContextUsage: (id) => reads.push(id),
      reconcileAgentState: (id) => reads.push(id),
      sid,
    });
    assert.deepEqual(reads, sid ? [sid] : []);
  }
  await state.teardown();

  // A fresh composer has no session to read yet. It holds no stream before it has
  // one either, so the event goes to the hook's own handler.
  const fresh = await renderSession(t, { session: null });
  fresh.hook.result.handleAgentEventRef.current({ type: "connected", sessionId: "pending", isStreaming: false });
  await fresh.step();
  assert.deepEqual(fresh.requests.filter((request) => request.url.startsWith("/api/agent/") && !request.command), []);
});
