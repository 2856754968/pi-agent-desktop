import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Script } from "node:vm";
import ts from "typescript";

const source = ts.createSourceFile(
  "useAgentSession.ts",
  await readFile(new URL("./useAgentSession.ts", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest,
  true,
);
const nodes = [];
function visit(node) {
  nodes.push(node);
  ts.forEachChild(node, visit);
}
visit(source);
const loader = nodes.find((node) => ts.isVariableDeclaration(node) && node.name.getText(source) === "loadModels");
const schedule = nodes.find((node) => ts.isVariableDeclaration(node) && node.name.getText(source) === "MODELS_RETRY_DELAYS_MS");
const sessionWait = nodes.find((node) => ts.isVariableDeclaration(node) && node.name.getText(source) === "MODELS_AFTER_SESSION_MAX_WAIT_MS");
const effect = nodes.find((node) => ts.isCallExpression(node)
  && node.expression.getText(source) === "useEffect"
  && node.arguments[1]?.getText(source) === "[loadModels, modelsRefreshKey]");
const retry = effect.arguments[0].body.statements.find(ts.isExpressionStatement).expression;
function script(text) {
  return new Script(ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText);
}
const loadScript = script(`(${loader.initializer.arguments[0].getText(source)})`);
const retryScript = script(retry.getText(source));

function setup(fetchImpl, openLoad = null) {
  const writes = [];
  const delays = [];
  const context = {
    Error, DOMException,
    controller: new AbortController(),
    newSessionCwd: "/project", session: null, isNew: true,
    sessionIdRef: { current: null }, thinkingLevelOverrideRef: { current: null },
    thinkingLevelPinsRef: { current: {} }, defaultThinkingLevelRef: { current: null },
    asConcreteThinkingLevel: (value) => (!value || value === "auto" ? null : value),
    fetch: fetchImpl,
    MODELS_RETRY_DELAYS_MS: script(schedule.initializer.getText(source)).runInNewContext(),
    MODELS_AFTER_SESSION_MAX_WAIT_MS: script(sessionWait.initializer.getText(source)).runInNewContext(),
    // The session's opening read the model list waits for (null for a new session).
    openLoad,
    delay: async (ms) => { delays.push(ms); },
  };
  for (const name of ["ModelError", "ModelNames", "ModelScopeWarnings", "ModelThinkingLevels", "ModelThinkingLevelMaps", "ModelList", "NewSessionDefaultModel", "NewSessionDefaultThinkingLevel", "SavedDefaultThinkingLevel"]) {
    context[`set${name}`] = (value) => writes.push([name, value]);
  }
  context.loadModels = loadScript.runInNewContext(context);
  return { context, writes, delays, run: () => retryScript.runInNewContext(context) };
}

/** Waits out each retry delay: no attempt a moment before it ends, the next one once it has. */
async function retries(state, delays, check) {
  for (const ms of delays) {
    const before = state.attempts();
    await state.tick(ms - 1);
    assert.equal(state.attempts(), before, `nothing before ${ms} ms`);
    await state.tick(1);
    assert.equal(state.attempts(), before + 1, `the next attempt after ${ms} ms`);
    check?.(state.attempts());
  }
}

/** A load that never answers: it ends once its request is cancelled. */
const unanswered = (_url, { signal }) => new Promise((_resolve, reject) => {
  signal.addEventListener("abort", () => reject(signal.reason), { once: true });
});

test("model-load failures stay visible through bounded retries and clear on recovery", async (t) => {
  for (const [fetchImpl, expected] of [
    [async () => { throw new TypeError("Failed to fetch"); }, "Failed to fetch"],
    [async () => Response.json({ error: "Access denied" }, { status: 403 }), "Access denied"],
    [async () => new Response("Unavailable", { status: 503 }), "Failed to load models (HTTP 503)"],
    [async () => ({ ok: true, json: async () => { throw new SyntaxError("Invalid JSON"); } }), "Invalid JSON"],
  ]) {
    const state = setup(fetchImpl);
    await state.run();
    assert.deepEqual(state.delays, [2_000, 5_000, 10_000]);
    assert.deepEqual(state.writes, Array.from({ length: 4 }, () => ["ModelError", expected]));
  }

  let attempts = 0;
  const recovered = await setup(t, async () => {
    if (++attempts === 1) throw new TypeError("Failed to fetch");
    return Response.json({
      models: { "custom:test": "Test" },
      modelList: [{ provider: "custom", id: "test", name: "Test" }],
      defaultModel: { provider: "custom", modelId: "test" },
      thinkingLevelPins: { "custom/test": "high" },
    });
  });
  assert.equal(recovered.result().modelError, "Failed to fetch");
  await retries(recovered, [2_000]);
  await recovered.tick(60_000);
  assert.equal(attempts, 2);
  assert.equal(recovered.result().modelError, null);
  assert.equal(recovered.result().modelList[0].id, "test");
  assert.equal(recovered.result().newSessionDefaultModel.modelId, "test");
  assert.equal(recovered.result().displayThinkingLevel, "high");
});

test("cancelling model loads prevents state writes and further retries", async () => {
  for (const status of [200, 403]) {
    let reading;
    let calls = 0;
    const read = new Promise((resolve) => { reading = resolve; });
    const state = await setup(t, async (url, init) => {
      if (++calls > 1) return unanswered(url, init);
      return {
        ok: status === 200, status,
        json: () => new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
          reading();
        }),
      };
    });
    await read;
    state.refresh();
    await state.step();
    await state.tick(60_000);
    assert.equal(state.result().modelError, null, String(status));
    assert.equal(state.result().modelsMissingCwd, null, String(status));
    assert.equal(state.attempts(), 2, "only the new load's request, no retry of the cancelled one");
    await state.teardown();
  }

  // An answer that lands just as the load is cancelled.
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  let lateCalls = 0;
  const late = await setup(t, async (url, init) => {
    if (++lateCalls > 1) return unanswered(url, init);
    return { ok: true, json: () => answered.then((cancel) => {
      cancel();
      assert.equal(init.signal.aborted, true);
      return { models: { "custom:test": "Test" }, modelList: [{ provider: "custom", id: "test", name: "Test" }] };
    }) };
  });
  answer(late.refresh);
  await late.step();
  assert.equal(lateCalls, 2);
  assert.deepEqual(late.result().modelList, []);
  assert.deepEqual(late.result().modelNames, {});
  assert.equal(late.result().modelError, null);
  await late.teardown();

  // A retry waiting out its delay when the load is cancelled.
  const waiting = await setup(t, async () => { throw new TypeError("Failed to fetch"); });
  assert.equal(waiting.attempts(), 1);
  waiting.hook.unmount();
  await waiting.tick(60_000);
  assert.equal(waiting.attempts(), 1);
});

test("the model list is requested only after the session's opening read settles", async () => {
  const opening = Promise.withResolvers();
  const fetched = [];
  const state = setup(async (url) => {
    fetched.push(url);
    return Response.json({ models: {}, modelList: [] });
  }, opening.promise);
  // Hold the capped wait open so only the opening read can release it.
  state.context.delay = (ms) => { state.delays.push(ms); return new Promise(() => {}); };

  const completed = state.run();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(fetched, [], "no model request while the session read is in flight");
  assert.deepEqual(state.delays, [state.context.MODELS_AFTER_SESSION_MAX_WAIT_MS]);

  opening.reject(new Error("session read failed"));
  await completed;
  assert.equal(fetched.length, 1, "a failed session read still lets the model list load");
});

test("a hung session read delays the model list only up to the cap", async () => {
  const fetched = [];
  const state = setup(async (url) => {
    fetched.push(url);
    return Response.json({ models: {}, modelList: [] });
  }, new Promise(() => {}));
  await state.run();
  assert.deepEqual(state.delays, [state.context.MODELS_AFTER_SESSION_MAX_WAIT_MS]);
  assert.equal(fetched.length, 1);
});
