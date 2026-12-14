import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { runInNewContext } from "node:vm";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ts from "typescript";
import { mkdtemp, rm } from "node:fs/promises";


const piSdkStub = { getPowerShellConfig() { throw new Error("No PowerShell executable found."); } };
const terminalSettingsStub = { resolveTerminalShell: () => ({ path: process.platform === "win32" ? "cmd.exe" : "/bin/sh", args: [] }) };

const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../", import.meta.url)) } });
const hostEnv = await jiti.import("./host-env.ts");
const { getTerminalCwd, terminalChecks, terminalShell, shellEnvironment, TERMINAL_RECONNECT_MS } = await jiti.import("./terminal-manager.ts");
const { GET } = await jiti.import("../app/api/terminal/[id]/events/route.ts");

async function terminalHarness(settings = terminalSettingsStub, spawnCalls = []) {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  const fakePty = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  // Timer/SSE behavior uses a controlled PTY. The native integration check
  // below owns the real shell and waits for it to exit before timers are mocked.
  runInNewContext(outputText, {
    exports, globalThis, process: { ...process, once() {} },
    require(id) {
      if (id === "node-pty") return { spawn: (...args) => { spawnCalls.push(args); return fakePty; } };
      if (id === "./terminal-settings") return settings;
      return id === "./paths" ? paths : require(id);
    },
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args),
    console,
  });
  return exports;
}
/** Lets an expiry that is waiting for its foreground check finish. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("native module load failures are deferred until creation and include repair instructions", async () => {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  runInNewContext(outputText, { exports, process, require(id) {
    if (id === "node-pty") throw new Error("Cannot find module pty.node");
    if (id === "./terminal-settings") return terminalSettingsStub;
    return id === "./paths" ? paths : require(id);
  } });
  assert.equal(exports.hasTerminal("missing"), false);
  assert.throws(() => exports.createTerminal(process.cwd(), 80, 24), (error) => {
    assert.match(error.message, /native terminal module/);
    assert.match(error.message, /npm rebuild node-pty --build-from-source --ignore-scripts=false --foreground-scripts/);
    assert.match(error.message, /Cannot find module pty.node/);
    return true;
  });
});

test("shell environment defaults to UTF-8 locale when the host has none", async () => {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const spawnCalls = [];
  const fakePty = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  const fakeRequire = (id) => {
    if (id === "node-pty") return { spawn: (...args) => { spawnCalls.push(args); return fakePty; } };
    if (id === "./terminal-settings") return terminalSettingsStub;
    if (id === "./paths") return paths;
    if (id === "./host-env.ts") return hostEnv;
    return require(id);
  };
  const envWithoutLocale = Object.fromEntries(Object.entries(process.env).filter(([k]) => !["LANG", "LC_ALL", "LC_CTYPE"].includes(k)));
  assert.equal(shellEnvironment(envWithoutLocale, process.platform).LANG, "C.UTF-8");
});

test("shell environment preserves a case-insensitive Windows locale", async () => {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const spawnCalls = [];
  const fakePty = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  const fakeRequire = (id) => {
    if (id === "node-pty") return { spawn: (...args) => { spawnCalls.push(args); return fakePty; } };
    if (id === "./terminal-settings") return terminalSettingsStub;
    if (id === "./paths") return paths;
    if (id === "./host-env.ts") return hostEnv;
    return require(id);
  };
  const rawEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !["lang", "lc_all", "lc_ctype"].includes(key.toLowerCase())));
  rawEnv.lang = "zh_CN.UTF-8";
  const envWithLocale = new Proxy(rawEnv, {
    get(target, key) {
      if (typeof key !== "string") return Reflect.get(target, key);
      const match = Object.keys(target).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
      return match ? target[match] : undefined;
    },
  });
  const env = shellEnvironment(envWithLocale, process.platform);
  assert.equal(env.lang, "zh_CN.UTF-8");
  assert.equal("LANG" in env, false);
});

test("Windows terminals close without a signal or a SIGKILL fallback (#1560)", async () => {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const killCalls = [];
  // node-pty's WindowsTerminal throws "Signals not supported on windows." for any signal.
  const makePty = () => ({ onData() {}, onExit() {}, write() {}, resize() {}, kill(...args) { if (args[0]) throw new Error("Signals not supported on windows."); killCalls.push(args); } });
  const fakeRequire = (id) => {
    if (id === "node-pty") return { spawn: () => makePty() };
    if (id === "./terminal-settings") return terminalSettingsStub;
    if (id === "@earendil-works/pi-coding-agent") return piSdkStub;
    if (id === "./paths") return paths;
    return require(id);
  };
  const timers = [];
  const fakeSetTimeout = (fn, ms) => { const timer = { fn, ms, unref() {} }; timers.push(timer); return timer; };
  const exports = {};
  runInNewContext(outputText, { exports, process: { ...process, env: { ComSpec: "cmd.exe" }, once() {}, platform: "win32" }, require: fakeRequire, setTimeout: fakeSetTimeout, clearTimeout() {}, console });
  const forced = exports.createTerminal(process.cwd(), 80, 24);
  const plain = exports.createTerminal(process.cwd(), 80, 24);
  timers.length = 0;
  assert.equal(exports.killTerminal(forced, true), true);
  assert.equal(exports.killTerminal(plain), true);
  assert.deepEqual(killCalls, [[], []]);
  assert.equal(timers.length, 0);
});

test("shell environment omits the web login password", async () => {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const spawnCalls = [];
  const fakePty = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  const fakeRequire = (id) => {
    if (id === "node-pty") return { spawn: (...args) => { spawnCalls.push(args); return fakePty; } };
    if (id === "./terminal-settings") return terminalSettingsStub;
    if (id === "./paths") return paths;
    if (id === "./host-env.ts") return hostEnv;
    return require(id);
  };
  const env = { ...process.env, PI_WEB_PASSWORD: "web-login-password", PI_USER_SETTING: "preserved" };
  const shellEnv = shellEnvironment(env, process.platform);
  assert.equal("PI_WEB_PASSWORD" in shellEnv, false);
  assert.equal(shellEnv.PI_USER_SETTING, "preserved");
});

function spawnTerminalWith(env, paths) {
  const require = createRequire(import.meta.url);
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const spawnCalls = [];
  const fakePty = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  const fakeRequire = (id) => {
    if (id === "node-pty") return { spawn: (...args) => { spawnCalls.push(args); return fakePty; } };
    if (id === "./terminal-settings") return terminalSettingsStub;
    if (id === "./paths") return paths;
    if (id === "./host-env.ts") return hostEnv;
    return require(id);
  };
  const exports = {};
  runInNewContext(outputText, { exports, process: { ...process, env, once() {}, platform: process.platform }, require: fakeRequire, setTimeout, clearTimeout, console });
  exports.createTerminal(process.cwd(), 80, 24);
  assert.equal(spawnCalls.length, 1);
  return spawnCalls[0][2].env;
}

test("desktop shell environment omits the desktop token and the app's own server variables", async () => {
  const paths = await jiti.import("./paths.ts");
  const env = spawnTerminalWith({
    ...process.env,
    PI_DESKTOP_API_TOKEN: "a".repeat(64),
    PI_DESKTOP_INSTANCE_ID: "instance",
    __NEXT_PRIVATE_STANDALONE_CONFIG: "{}",
    PORT: "30141",
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PI_WEB_PARENT_PID: "1",
    PI_USER_SETTING: "preserved",
  }, paths);
  for (const name of ["PI_DESKTOP_API_TOKEN", "PI_DESKTOP_INSTANCE_ID", "__NEXT_PRIVATE_STANDALONE_CONFIG", "PORT", "NODE_ENV", "HOSTNAME", "PI_WEB_PARENT_PID"]) {
    assert.equal(name in env, false, name);
  }
  assert.equal(env.PI_USER_SETTING, "preserved");
});

test("web server shell keeps the user's own PORT and NODE_ENV", async () => {
  const paths = await jiti.import("./paths.ts");
  const base = { ...process.env, PORT: "3000", NODE_ENV: "development" };
  delete base.PI_DESKTOP_API_TOKEN;
  const env = spawnTerminalWith(base, paths);
  assert.equal(env.PORT, "3000");
  assert.equal(env.NODE_ENV, "development");
});

test("native PTY starts after install, reuses its process and supports forced close", async (t) => {
  const agent = await mkdtemp(join(tmpdir(), "pi-native-terminal-"));
  t.after(() => rm(agent, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  // node-pty's ConPTY worker can outlive the shell. Give the native integration
  // its own process, and exit it only after the actual shell exit was observed.
  const program = `
    const assert = require('node:assert/strict');
    const { createJiti } = require('jiti');
    (async () => {
      const jiti = createJiti(process.cwd() + '/native-terminal-test.mjs');
      const terminal = await jiti.import('./lib/terminal-manager.ts');
      const id = terminal.createTerminal(process.cwd(), 80, 24);
      const record = globalThis.__piWebTerminals.get(id);
      const watchdog = setTimeout(() => process.exit(2), 12000);
      record.pty.onExit(() => {
        clearTimeout(watchdog);
        assert.equal(terminal.hasTerminal(id), false);
        console.log('NATIVE_TERMINAL_CLOSED');
        process.exit(0);
      });
      const subscription = record.pty.onData(() => {
        subscription.dispose();
        assert.ok(record.pty.pid > 0);
        assert.equal(terminal.getTerminalCwd(id), process.cwd());
        assert.equal(terminal.createTerminal(process.cwd(), 100, 30, id), id);
        assert.strictEqual(globalThis.__piWebTerminals.get(id), record);
        assert.throws(() => terminal.createTerminal(process.cwd() + '/other', 80, 24, id), /different workspace/);
        assert.ok(record.cleanupTimer);
        terminal.killTerminal(id, true);
      });
    })().catch(error => { console.error(error); process.exit(1); });
  `;
  const { stdout } = await promisify(execFile)(process.execPath, ["-e", program], {
    cwd: fileURLToPath(new URL("../", import.meta.url)), timeout: 15000, windowsHide: true,
    env: { ...process.env, PI_CODING_AGENT_DIR: agent },
  });
  assert.match(stdout, /NATIVE_TERMINAL_CLOSED/);
});

test("a changed default selects the next PTY without replacing an existing terminal", async (t) => {
  let selected = { path: "/bin/zsh", args: ["-l"] };
  const calls = [];
  const terminal = await terminalHarness({ resolveTerminalShell: () => selected }, calls);
  const first = terminal.createTerminal(process.cwd(), 80, 24);
  t.after(() => terminal.killTerminal(first, true));
  selected = { path: "/opt/homebrew/bin/pwsh", args: ["-NoLogo"] };
  assert.equal(terminal.createTerminal(process.cwd(), 80, 24, first), first);
  assert.equal(calls.length, 1);
  const second = terminal.createTerminal(process.cwd(), 80, 24);
  t.after(() => terminal.killTerminal(second, true));
  assert.deepEqual(calls.map(call => [call[0], call[1]]), [["/bin/zsh", ["-l"]], ["/opt/homebrew/bin/pwsh", ["-NoLogo"]]]);
});

test("connected terminals outlive the grace period; only the last disconnect starts expiry", async (t) => {
  const { createTerminal, subscribeTerminal, hasTerminal, killTerminal } = await terminalHarness();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // A shell just started may still be running its profile's commands.
  t.mock.method(terminalChecks, "runsForegroundProgram", async () => false);
  const id = createTerminal(process.cwd(), 80, 24);
  t.after(() => killTerminal(id));
  const first = subscribeTerminal(id, () => {});
  const second = subscribeTerminal(id, () => {});
  first.unsubscribe();
  t.mock.timers.tick(TERMINAL_RECONNECT_MS * 2);
  assert.ok(hasTerminal(id));
  second.unsubscribe();
  t.mock.timers.tick(TERMINAL_RECONNECT_MS - 1);
  assert.ok(hasTerminal(id));
  const resumed = subscribeTerminal(id, () => {});
  t.mock.timers.tick(TERMINAL_RECONNECT_MS);
  assert.ok(hasTerminal(id));
  resumed.unsubscribe();
  t.mock.timers.tick(TERMINAL_RECONNECT_MS);
  await settle();
  assert.equal(hasTerminal(id), false);
});

test("unclaimed creations expire without requiring a browser cleanup request", async (t) => {
  const { createTerminal, hasTerminal, killTerminal } = await terminalHarness();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const id = createTerminal(process.cwd(), 80, 24);
  t.after(() => killTerminal(id));
  t.mock.timers.tick(TERMINAL_RECONNECT_MS);
  await settle();
  assert.equal(hasTerminal(id), false);
});

test("SSE resumes from Last-Event-ID and cancellation releases the connection lease", async (t) => {
  const { createTerminal, killTerminal } = await terminalHarness();
  const id = createTerminal(process.cwd(), 80, 24);
  t.after(() => killTerminal(id));
  const record = globalThis.__piWebTerminals.get(id);
  record.backlog = "old\r\nnew\r\n";
  record.offset = record.backlog.length;
  const request = new Request("http://localhost/events?after=0", { headers: { "Last-Event-ID": "5" } });
  const response = await GET(request, { params: Promise.resolve({ id }) });
  const reader = response.body.getReader();
  await reader.read();
  const replay = new TextDecoder().decode((await reader.read()).value);
  assert.match(replay, /id: 10\n/);
  assert.deepEqual(JSON.parse(replay.split("data: ")[1]), { type: "output", data: "new\r\n", offset: 10, reset: false });
  await reader.cancel();
  assert.equal(record.listeners.size, 0);
  assert.ok(record.cleanupTimer);
});

test("expired output cursors reset bounded history, while explicit close ends connected streams", async (t) => {
  const { createTerminal, subscribeTerminal, hasTerminal, killTerminal } = await terminalHarness();
  const id = createTerminal(process.cwd(), 80, 24);
  t.after(() => killTerminal(id));
  const record = globalThis.__piWebTerminals.get(id);
  record.backlog = "tail";
  record.offset = 100;
  const subscription = subscribeTerminal(id, () => {}, 10);
  assert.deepEqual({ ...subscription.output }, { type: "output", data: "tail", offset: 100, reset: true });
  subscription.unsubscribe();
  const response = await GET(new Request("http://localhost/events"), { params: Promise.resolve({ id }) });
  const reader = response.body.getReader();
  await reader.read();
  await reader.read();
  killTerminal(id);
  assert.match(new TextDecoder().decode((await reader.read()).value), /"type":"closed"/);
  assert.equal((await reader.read()).done, true);
  assert.equal(record.listeners.size, 0);
  assert.equal(hasTerminal(id), false);
});

/** Moves the sandbox's clock to its one armed timer, runs it, and lets the expiry finish. */
async function sandboxedTerminalManager({ platform = process.platform, modules = {} } = {}) {
  const require = createRequire(import.meta.url);
  const paths = await jiti.import("./paths.ts");
  const source = readFileSync(new URL("./terminal-manager.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const clock = { now: 1_000 };
  const timers = new Set();
  const processHandlers = [];
  const exits = [];
  const kills = [];
  const fakePty = () => ({ pid: 4242, onData() {}, onExit(handler) { exits.push(handler); }, write() {}, resize() {}, kill(signal) { kills.push(signal); } });
  const sandbox = {
    exports: {},
    process: { ...process, env: process.env, platform, once: (event) => processHandlers.push(event) },
    require(id) {
      if (id === "node-pty") return { spawn: fakePty };
      if (id === "@earendil-works/pi-coding-agent") return piSdkStub;
      if (id === "./terminal-settings") return terminalSettingsStub;
      if (modules[id]) return modules[id];
      return id === "./paths" ? paths : require(id);
    },
    setTimeout: (callback, ms) => {
      const timer = { callback, ms, unref() {} };
      timers.add(timer);
      return timer;
    },
    clearTimeout: (timer) => timers.delete(timer),
    Date: { now: () => clock.now },
    console,
  };
  runInNewContext(outputText, sandbox);
  // Copied out of the sandbox's realm, so deepEqual compares plain objects.
  const stats = (now) => ({ ...sandbox.exports.getTerminalStats(now) });
  return { exports: sandbox.exports, sandbox, stats, clock, timers, processHandlers, exits, kills };
}

test("terminal stats read a missing registry as empty without creating it or its process handlers", async () => {
  const { sandbox, stats, processHandlers } = await sandboxedTerminalManager();
  assert.deepEqual(stats(), { count: 0, listeners: 0, detached: 0, exited: 0, nextCleanupAt: null });
  assert.equal(sandbox.__piWebTerminals, undefined);
  assert.deepEqual(processHandlers, []);
});

test("terminal stats follow the cleanup deadline, which a reattached stream clears, and touch no timer", async () => {
  const { exports, sandbox, stats, clock, timers, exits } = await sandboxedTerminalManager();
  const id = exports.createTerminal(process.cwd(), 80, 24);
  const record = sandbox.__piWebTerminals.get(id);
  assert.deepEqual(stats(), { count: 1, listeners: 0, detached: 1, exited: 0, nextCleanupAt: 1_000 + TERMINAL_RECONNECT_MS });
  const [unclaimed] = timers;
  assert.deepEqual([...timers], [unclaimed], "reading armed nothing");

  clock.now = 5_000;
  const first = exports.subscribeTerminal(id, () => {});
  assert.equal(record.cleanupAt, null);
  assert.equal(timers.size, 0);
  assert.deepEqual(stats(), { count: 1, listeners: 1, detached: 0, exited: 0, nextCleanupAt: null });
  first.unsubscribe();
  assert.equal(stats().nextCleanupAt, 5_000 + TERMINAL_RECONNECT_MS);

  clock.now = 6_000;
  const second = exports.subscribeTerminal(id, () => {});
  assert.equal(stats().nextCleanupAt, null, "a reattach cancels the cleanup");
  exits[0]({ exitCode: 0 });
  assert.deepEqual(stats(), { count: 1, listeners: 1, detached: 0, exited: 1, nextCleanupAt: null });
  second.unsubscribe();
  assert.equal(stats().nextCleanupAt, 6_000 + TERMINAL_RECONNECT_MS);
  // An overdue deadline reads as now: the timer fires on the next turn of the loop.
  assert.equal(stats(6_000 + TERMINAL_RECONNECT_MS + 500).nextCleanupAt, 6_000 + TERMINAL_RECONNECT_MS + 500);

  // A record created before a hot reload has no cleanupAt.
  sandbox.__piWebTerminals.set("older", { listeners: new Set([() => {}]), exited: false, exitCode: null, cleanupTimer: null });
  assert.deepEqual(stats(), { count: 2, listeners: 1, detached: 1, exited: 1, nextCleanupAt: 6_000 + TERMINAL_RECONNECT_MS });
  assert.equal(timers.size, 1);

  exports.killTerminal(id);
  assert.equal(record.cleanupAt, null);
  assert.deepEqual(stats(), { count: 1, listeners: 1, detached: 0, exited: 0, nextCleanupAt: null });
});

/** Moves the sandbox's clock to its one armed timer, runs it, and lets the expiry finish. */
async function runCleanupTimer({ clock, timers }) {
  assert.equal(timers.size, 1);
  const [timer] = timers;
  timers.delete(timer);
  clock.now += timer.ms;
  timer.callback();
  await settle();
}

test("a terminal with no stream is kept while a program runs in it, and closed once nothing does", async () => {
  const manager = await sandboxedTerminalManager();
  const { exports, stats, clock } = manager;
  let running = true;
  const checked = [];
  exports.terminalChecks.runsForegroundProgram = async (pid) => { checked.push(pid); return running; };
  const id = exports.createTerminal(process.cwd(), 80, 24);
  exports.subscribeTerminal(id, () => {}).unsubscribe();
  for (let check = 0; check < 30; check += 1) await runCleanupTimer(manager);
  assert.ok(exports.hasTerminal(id), "kept for an hour");
  assert.equal(checked.length, 30);
  assert.equal(checked[0], 4242, "the shell's process is checked");
  assert.equal(stats().nextCleanupAt, clock.now + TERMINAL_RECONNECT_MS, "looked at again after the same time");
  running = false;
  await runCleanupTimer(manager);
  assert.equal(exports.hasTerminal(id), false);
  assert.deepEqual(manager.kills, [undefined], "closed as an expiry always was, with SIGHUP first");
});

test("a stream that comes back while the check runs keeps the terminal and its fresh state", async () => {
  const manager = await sandboxedTerminalManager();
  const { exports, timers, clock } = manager;
  let answer;
  exports.terminalChecks.runsForegroundProgram = () => new Promise((resolve) => { answer = resolve; });
  const id = exports.createTerminal(process.cwd(), 80, 24);
  const [timer] = timers;
  timers.delete(timer);
  clock.now += timer.ms;
  timer.callback();
  const subscription = exports.subscribeTerminal(id, () => {});
  answer(false);
  await settle();
  assert.ok(exports.hasTerminal(id), "not closed under the returning page");
  assert.equal(timers.size, 0, "no expiry while a stream is attached");
  subscription.unsubscribe();
  assert.equal(timers.size, 1, "the next disconnect starts a fresh grace period");
});

test("a terminal whose shell has exited is closed without looking for programs", async () => {
  const manager = await sandboxedTerminalManager();
  const { exports, exits } = manager;
  let checks = 0;
  exports.terminalChecks.runsForegroundProgram = async () => { checks += 1; return true; };
  const id = exports.createTerminal(process.cwd(), 80, 24);
  exits[0]({ exitCode: 0 });
  await runCleanupTimer(manager);
  assert.equal(exports.hasTerminal(id), false);
  assert.equal(checks, 0);
});

test("on Windows a terminal with no stream is closed after the grace period, as before", async () => {
  const manager = await sandboxedTerminalManager({ platform: "win32" });
  const { exports } = manager;
  assert.equal(await exports.terminalChecks.runsForegroundProgram(process.pid), false, "no check is run");
  const id = exports.createTerminal(process.cwd(), 80, 24);
  await runCleanupTimer(manager);
  assert.equal(exports.hasTerminal(id), false);
});

/** The check as macOS runs it: the module with no /proc to read, so it asks `ps`. */
async function foregroundCheckWithoutProc() {
  const noProc = { readFile: async () => { throw Object.assign(new Error("no /proc"), { code: "ENOENT" }); } };
  const { exports } = await sandboxedTerminalManager({ modules: { "fs/promises": noProc } });
  return exports.terminalChecks.runsForegroundProgram;
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 100));

/** A real shell in a pty, once it has run its profile, and `until(check, wanted)` to read its state. */
async function startedShell(t) {
  const id = createTerminal(process.cwd(), 80, 24);
  t.after(() => killTerminal(id, true));
  const { pty } = globalThis.__piWebTerminals.get(id);
  let output = "";
  const stream = subscribeTerminal(id, (event) => { if (event.type === "output") output += event.data; });
  t.after(() => stream.unsubscribe());
  // A login shell runs its profile first, which may run programs of its own (it does on GitHub's
  // runners). The shell reads this line only once the profile is done; the arithmetic keeps the
  // echoed command line from matching.
  pty.write("echo READY_$((40 + 2))\r");
  for (let tries = 0; tries < 100 && !output.includes("READY_42"); tries += 1) await pause();
  assert.match(output, /READY_42/, "the shell started");
  // The answer it waited for, seen three times in a row, so a program starting or ending just then
  // is not mistaken for the shell's state.
  const until = async (check, wanted) => {
    let seen = 0;
    for (let tries = 0; tries < 100 && seen < 3; tries += 1) {
      seen = await check(pty.pid) === wanted ? seen + 1 : 0;
      if (seen < 3) await pause();
    }
    return seen === 3 ? wanted : !wanted;
  };
  return { pty, until };
}

/** The pids of a process's children. */
function childPids(pid) {
  try {
    return execFileSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).split("\n").filter(Boolean).map(Number);
  } catch {
    return []; // pgrep exits with 1 when it finds none
  }
}

const foregroundChecks = [
  ["/proc where there is one", async () => terminalChecks.runsForegroundProgram],
  ["ps, as on macOS", foregroundCheckWithoutProc],
];

for (const [name, load] of foregroundChecks) {
  test(`a real shell counts as busy only while a program runs in its foreground (${name})`, async (t) => {
    if (process.platform === "win32") return t.skip("Windows has no foreground check");
    const check = await load();
    const { pty, until } = await startedShell(t);
    assert.equal(await until(check, false), false, "an idle prompt");
    pty.write("sleep 30\r");
    assert.equal(await until(check, true), true, "a command in the foreground");
    pty.write("\x03");
    assert.equal(await until(check, false), false, "after Ctrl+C");
    pty.write("sleep 30 | cat\r");
    assert.equal(await until(check, true), true, "a pipeline in the foreground");
    pty.write("\x03");
    assert.equal(await until(check, false), false, "after Ctrl+C ended the pipeline");
    pty.write("sleep 30 &\r");
    for (let tries = 0; tries < 100 && !childPids(pty.pid).length; tries += 1) await pause();
    assert.equal(childPids(pty.pid).length, 1, "the background job runs");
    assert.equal(await until(check, false), false, "a background job does not keep the terminal");
    pty.write("kill %1\r");
    for (let tries = 0; tries < 100 && childPids(pty.pid).length; tries += 1) await pause();
    assert.deepEqual(childPids(pty.pid), [], "the job ended, so the test leaves nothing running");
  });

  test(`a helper the shell's profile left running does not make an idle prompt busy (${name})`, async (t) => {
    if (process.platform === "win32") return t.skip("Windows has no foreground check");
    // What a prompt theme does (powerlevel10k's gitstatusd, zsh-async workers): the profile starts
    // a process, takes it out of the job table, and it stays the shell's child at every prompt.
    const disowned = { zsh: "sleep 100000 &!", bash: "sleep 100000 & disown" }[basename(terminalShell().file)];
    if (!disowned) return t.skip(`no scratch profile written for ${terminalShell().file}`);
    const home = mkdtempSync(join(tmpdir(), "pi-web-terminal-profile-"));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    for (const profile of [".zshrc", ".bash_profile"]) writeFileSync(join(home, profile), `${disowned}\n`);
    const saved = { HOME: process.env.HOME, ZDOTDIR: process.env.ZDOTDIR };
    Object.assign(process.env, { HOME: home, ZDOTDIR: home });
    t.after(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const check = await load();
    const { pty, until } = await startedShell(t);
    const helpers = childPids(pty.pid);
    t.after(() => { for (const pid of helpers) try { process.kill(pid, "SIGKILL"); } catch { /* gone */ } });
    assert.equal(helpers.length, 1, "the helper is the shell's child at the prompt");
    assert.equal(await until(check, false), false, "an idle prompt, whatever the helper");
    pty.write("sleep 30\r");
    assert.equal(await until(check, true), true, "a command in the foreground");
    pty.write("\x03");
    assert.equal(await until(check, false), false, "after Ctrl+C, with the helper still running");
    assert.deepEqual(childPids(pty.pid), helpers);
  });
}
