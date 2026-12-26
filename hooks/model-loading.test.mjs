import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mock, test } from "node:test";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { renderHook } from "./__fixtures__/react-hook-shim.mjs";

const shimPath = fileURLToPath(new URL("./__fixtures__/react-hook-shim.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { tsconfigPaths: true, alias: { react: shimPath } });
const settle = () => new Promise((resolve) => setImmediate(resolve));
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
  for (const name of ["ModelError", "ModelNames", "ModelScopeWarnings", "ModelThinkingLevels", "ModelThinkingLevelMaps", "ModelList", "ModelsLoaded", "NewSessionDefaultModel", "NewSessionDefaultThinkingLevel", "SavedDefaultThinkingLevel"]) {
    context[`set${name}`] = (value) => writes.push([name, value]);
  }
  context.setDefaultThinkingLevel = context.setNewSessionDefaultThinkingLevel;
  context.loadModels = loadScript.runInNewContext(context);
  return { context, writes, delays, run: () => retryScript.runInNewContext(context) };
}

test("model-load failures stay visible through bounded retries and clear on recovery", async () => {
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
  const recovered = setup(async () => {
    if (++attempts === 1) throw new TypeError("Failed to fetch");
    return Response.json({
      models: { "custom:test": "Test" },
      modelList: [{ provider: "custom", id: "test", name: "Test" }],
      defaultModel: { provider: "custom", modelId: "test" },
      thinkingLevelPins: { "custom/test": "high" },
    });
  });
  await recovered.run();
  assert.equal(attempts, 2);
  assert.deepEqual(recovered.delays, [2_000]);
  assert.deepEqual(recovered.writes.filter(([name]) => name === "ModelError"), [["ModelError", "Failed to fetch"], ["ModelError", null]]);
  assert.ok(recovered.writes.some(([name, value]) => name === "ModelList" && value[0].id === "test"));
  assert.ok(recovered.writes.some(([name, value]) => name === "NewSessionDefaultModel" && value.modelId === "test"));
  assert.ok(recovered.writes.some(([name, value]) => name === "NewSessionDefaultThinkingLevel" && value === "high"));
});

test("cancelling model loads prevents state writes and further retries", async () => {
  for (const status of [200, 403]) {
    const reading = Promise.withResolvers();
    const state = setup(async (_url, { signal }) => ({
      ok: status === 200, status,
      json: () => new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        reading.resolve();
      }),
    }));
    const completed = state.run();
    await reading.promise;
    state.context.controller.abort();
    await completed;
    assert.deepEqual(state.writes, []);
    assert.deepEqual(state.delays, []);
  }

  const late = setup(async (_url, { signal }) => ({
    ok: true,
    json: async () => {
      late.context.controller.abort();
      assert.equal(signal.aborted, true);
      return { models: {}, modelList: [] };
    },
  }));
  await late.run();
  assert.deepEqual(late.writes, []);

  let attempts = 0;
  const waiting = setup(async () => { attempts++; throw new TypeError("Failed to fetch"); });
  waiting.context.delay = async () => waiting.context.controller.abort();
  await waiting.run();
  assert.equal(attempts, 1);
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

const { useSessionModels } = await jiti.import("./useSessionModels.ts");

async function setupModels(t, fetchImpl, { initialChoices = null, sessionId = null } = {}) {
  const savedFetch = globalThis.fetch;
  mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  globalThis.fetch = async (url, init) => { attempts++; return fetchImpl(url, init); };
  let props = {
    isNew: true,
    session: null,
    newSessionCwd: "/project",
    context: undefined,
    initialChoices,
    modelsRefreshKey: 0,
    onNewSessionChoicesChange: undefined,
    addNotice() {},
    sessionIdRef: { current: sessionId },
    ensuringNewSessionRef: { current: null },
    agentRunningRef: { current: false },
    bashRunningRef: { current: false },
    sessionHookMountedRef: { current: true },
    loadSessionRef: { current: async () => null },
  };
  const hook = renderHook(useSessionModels, props);
  let tornDown = false;
  const teardown = async () => {
    if (tornDown) return;
    tornDown = true;
    hook.unmount();
    mock.timers.reset();
    await settle();
    globalThis.fetch = savedFetch;
  };
  t.after(teardown);
  const step = async () => { await settle(); hook.flush(); };
  const tick = async (ms) => { mock.timers.tick(ms); await step(); };
  // A new modelsRefreshKey: the load under way is cancelled and another starts.
  const refresh = () => { props = { ...props, modelsRefreshKey: props.modelsRefreshKey + 1 }; hook.rerender(props); };
  await step();
  return { hook, step, tick, refresh, teardown, attempts: () => attempts, result: () => hook.result };
}

test("a fresh composer shows the reasoning level a model will start on, not one it does not offer (#1986)", async (t) => {
  // models.json maps medium (and minimal) to null: pi starts the model on the next level up.
  const state = await setupModels(t, async () => Response.json({
    models: { "local:plain": "Plain", "local:qwen": "Qwen" },
    modelList: [{ provider: "local", id: "plain", name: "Plain" }, { provider: "local", id: "qwen", name: "Qwen" }],
    defaultModel: { provider: "local", modelId: "qwen" },
    defaultThinkingLevel: "medium",
    thinkingLevels: {
      "local:plain": ["off", "minimal", "low", "medium", "high"],
      "local:qwen": ["off", "low", "high", "xhigh"],
    },
  }));
  assert.equal(state.result().displayThinkingLevel, "high", "the default model");

  await state.result().handleModelChange("local", "plain");
  await state.step();
  assert.equal(state.result().displayThinkingLevel, "medium");
  await state.result().handleModelChange("local", "qwen");
  await state.step();
  assert.equal(state.result().displayThinkingLevel, "high", "a model switched to");

  // A level picked on another model is sent as picked; pi moves it the same way.
  await state.result().handleModelChange("local", "plain");
  await state.result().handleThinkingLevelChange("minimal");
  await state.step();
  assert.equal(state.result().displayThinkingLevel, "minimal");
  await state.result().handleModelChange("local", "qwen");
  await state.step();
  assert.equal(state.result().displayThinkingLevel, "low");
  assert.equal(state.result().thinkingLevelOverrideRef.current, "minimal");
});

test("a session started behind a fresh composer keeps the picked level across a model switch (#1986)", async (t) => {
  const levels = {
    "local:plain": ["off", "minimal", "low", "medium", "high"],
    "local:qwen": ["off", "low", "high", "xhigh"],
    "local:other": ["off", "low", "medium", "high"],
  };
  // pi's session: set_model takes the default level (no per-model level here) and clamps it,
  // set_thinking_level clamps the level asked for.
  const clamp = (model, level) => {
    const order = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
    const supported = levels[model];
    const at = order.indexOf(level);
    return order.slice(at).find((item) => supported.includes(item))
      ?? order.slice(0, at).reverse().find((item) => supported.includes(item)) ?? "off";
  };
  const pi = { model: "local:plain", level: "medium" };
  const commands = [];
  const state = await setupModels(t, async (url, init) => {
    if (url.startsWith("/api/models")) {
      return Response.json({
        models: { "local:plain": "Plain", "local:qwen": "Qwen", "local:other": "Other" },
        modelList: ["plain", "qwen", "other"].map((id) => ({ provider: "local", id, name: id })),
        defaultModel: { provider: "local", modelId: "plain" },
        defaultThinkingLevel: "medium",
        thinkingLevels: levels,
        thinkingLevelPins: { "local/qwen": "xhigh" },
      });
    }
    if (url === "/api/agent/sid?systemPrompt=0") {
      return Response.json({ state: { model: { provider: "local", id: pi.model.split(":")[1] }, thinkingLevel: pi.level } });
    }
    if (url === "/api/agent/sid" && init?.method === "POST") {
      const command = JSON.parse(init.body);
      commands.push(command.type === "set_model" ? `set_model ${command.modelId}` : `${command.type} ${command.level}`);
      if (command.type === "set_model") {
        pi.model = `${command.provider}:${command.modelId}`;
        pi.level = clamp(pi.model, "medium");
      }
      if (command.type === "set_thinking_level") pi.level = clamp(pi.model, command.level);
      return Response.json({ success: true, data: null });
    }
    throw new Error(`unexpected ${url}`);
  }, { sessionId: "sid" });

  // A pick, then a switch: pi runs the pick on the new model, as a start would.
  await state.result().handleThinkingLevelChange("low");
  await state.result().handleModelChange("local", "other");
  await state.step();
  assert.deepEqual(commands, ["set_thinking_level low", "set_model other", "set_thinking_level low"]);
  assert.equal(pi.level, "low");
  assert.equal(state.result().displayThinkingLevel, "low");

  // No pick: a model's enabledModels pin is the level it starts on.
  await state.result().handleThinkingLevelChange("auto");
  commands.length = 0;
  await state.result().handleModelChange("local", "qwen");
  await state.step();
  assert.deepEqual(commands, ["set_model qwen", "set_thinking_level xhigh"]);
  assert.equal(pi.level, "xhigh");
  assert.equal(state.result().displayThinkingLevel, "xhigh");

  // Neither: the composer shows the level pi took.
  commands.length = 0;
  await state.result().handleModelChange("local", "other");
  await state.step();
  assert.deepEqual(commands, ["set_model other"]);
  assert.equal(pi.level, "medium");
  assert.equal(state.result().displayThinkingLevel, "medium");
});

test("a level picked while a started session's model switch is in flight, or back to automatic, is the level pi runs (#1986)", async (t) => {
  const levels = { "local:plain": ["off", "minimal", "low", "medium", "high"], "local:other": ["off", "low", "medium", "high"] };
  // pi's session: set_model takes the default level (no per-model level here); its answer can wait.
  const pi = { model: "local:plain", level: "medium" };
  let holdSetModel = null;
  const state = await setupModels(t, async (url, init) => {
    if (url.startsWith("/api/models")) {
      return Response.json({
        models: { "local:plain": "Plain", "local:other": "Other" },
        modelList: ["plain", "other"].map((id) => ({ provider: "local", id, name: id })),
        defaultModel: { provider: "local", modelId: "plain" },
        defaultThinkingLevel: "medium",
        thinkingLevels: levels,
      });
    }
    if (url === "/api/agent/sid?systemPrompt=0") {
      return Response.json({ state: { model: { provider: "local", id: pi.model.split(":")[1] }, thinkingLevel: pi.level } });
    }
    if (url === "/api/agent/sid" && init?.method === "POST") {
      const command = JSON.parse(init.body);
      if (command.type === "set_model") {
        if (holdSetModel) await holdSetModel;
        pi.model = `${command.provider}:${command.modelId}`;
        pi.level = "medium";
      }
      if (command.type === "set_thinking_level") pi.level = command.level;
      return Response.json({ success: true, data: null });
    }
    throw new Error(`unexpected ${url}`);
  }, { sessionId: "sid" });

  // The pick reaches pi before the switch does, which then puts the default in its place.
  let release;
  holdSetModel = new Promise((resolve) => { release = resolve; });
  const switching = state.result().handleModelChange("local", "other");
  await state.step();
  await state.result().handleThinkingLevelChange("low");
  holdSetModel = null;
  release();
  await switching;
  await state.step();
  assert.equal(pi.level, "low");
  assert.equal(state.result().displayThinkingLevel, "low");

  // Back to automatic: pi runs the level the composer shows for it, not the earlier pick.
  await state.result().handleThinkingLevelChange("auto");
  await state.step();
  assert.equal(state.result().displayThinkingLevel, "medium");
  assert.equal(pi.level, "medium");
});
