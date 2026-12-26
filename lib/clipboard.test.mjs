import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { copyText } = await jiti.import("./clipboard.ts");

/**
 * Stands in for the browser globals `copyText` reaches for, and records what the
 * fallback path did with them. `navigator.clipboard` is left off for the
 * fallback cases: a page that is not a secure context does not have it, which is
 * exactly the environment the fallback exists for.
 */
function stubDom({ execResult, throwOnExec = false, clipboard } = {}) {
  const calls = { select: 0, exec: [], appended: 0, removed: 0 };
  const textarea = {
    value: "",
    style: {},
    setAttribute() {},
    focus() {},
    setSelectionRange() {},
    select: () => { calls.select += 1; },
    remove: () => { calls.removed += 1; },
  };
  const previous = {
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    document: Object.getOwnPropertyDescriptor(globalThis, "document"),
    window: Object.getOwnPropertyDescriptor(globalThis, "window"),
    Element: Object.getOwnPropertyDescriptor(globalThis, "Element"),
    HTMLElement: Object.getOwnPropertyDescriptor(globalThis, "HTMLElement"),
    HTMLInputElement: Object.getOwnPropertyDescriptor(globalThis, "HTMLInputElement"),
    HTMLTextAreaElement: Object.getOwnPropertyDescriptor(globalThis, "HTMLTextAreaElement"),
  };
  // Node 24 exposes `navigator` as a getter-only global, so plain assignment
  // throws; define both names instead and put their descriptors back afterwards.
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("navigator", clipboard ? { clipboard } : {});
  for (const name of ["Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement"]) define(name, class {});
  let copyHandler;
  define("window", {
    getSelection: () => null,
    addEventListener: (_type, handler) => { copyHandler = handler; },
    removeEventListener: () => { copyHandler = undefined; },
  });
  define("document", {
    querySelector: () => null,
    createElement: (tag) => {
      assert.equal(tag, "textarea");
      return textarea;
    },
    body: {
      appendChild: () => { calls.appended += 1; },
    },
    execCommand: (command) => {
      calls.exec.push(command);
      if (throwOnExec) throw new Error("execCommand is gone");
      if (execResult) copyHandler?.({
        clipboardData: { setData: (_type, text) => assert.equal(text, textarea.value) },
        preventDefault() {},
        stopImmediatePropagation() {},
      });
      return execResult;
    },
  });
  return {
    calls,
    textarea,
    restore: () => {
      for (const [name, descriptor] of Object.entries(previous)) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    },
  };
}

test("a secure context hands the text to the async clipboard and touches no textarea", async () => {
  const handed = [];
  const dom = stubDom({ clipboard: { writeText: (text) => { handed.push(text); return Promise.resolve(); } } });
  try {
    await copyText("hello");
  } finally {
    dom.restore();
  }
  assert.deepEqual(handed, ["hello"]);
  assert.equal(dom.calls.exec.length, 0);
});

test("a non-secure context copies through the textarea fallback", async () => {
  const dom = stubDom({ execResult: true });
  try {
    await copyText("whole file");
  } finally {
    dom.restore();
  }
  assert.equal(dom.textarea.value, "whole file");
  assert.equal(dom.calls.select, 1);
  assert.deepEqual(dom.calls.exec, ["copy"]);
  assert.equal(dom.calls.appended, 1);
  assert.equal(dom.calls.removed, 1);
});

test("a refused fallback copy rejects instead of claiming success", async () => {
  // The browser can say no even without `navigator.clipboard`: no user
  // activation, a locked-down platform. Reporting success here made the caller's
  // "Copied" a lie, and nothing on screen said the text never left the page.
  const dom = stubDom({ execResult: false });
  try {
    await assert.rejects(copyText("refused"), /copy failed/i);
  } finally {
    dom.restore();
  }
  // The textarea is gone before the rejection travels: no hidden node stays behind.
  assert.equal(dom.calls.removed, 1);
});

test("a throwing fallback copy rejects with the browser's error", async () => {
  const dom = stubDom({ throwOnExec: true });
  try {
    await assert.rejects(copyText("boom"), /execCommand is gone/);
  } finally {
    dom.restore();
  }
  assert.equal(dom.calls.removed, 1);
});

const root = join(import.meta.dirname, "..");

// copyText() rejects when the browser refuses (plain http on a LAN, say). Left
// unhandled, the rejection is reported as an app error (lib/telemetry/client.ts).
test("every copyText() call handles a refused copy", () => {
  const unhandled = [];
  let calls = 0;
  for (const dir of ["components", "hooks", "app"]) {
    for (const name of readdirSync(join(root, dir), { recursive: true })) {
      if (!/\.tsx?$/.test(name)) continue;
      const text = readFileSync(join(root, dir, name), "utf8");
      if (!text.includes("copyText(")) continue;
      const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node) => {
        if (ts.isCallExpression(node) && node.expression.getText(file) === "copyText") {
          calls += 1;
          let handled = false;
          let current = node;
          while (ts.isPropertyAccessExpression(current.parent) && ts.isCallExpression(current.parent.parent)) {
            const method = current.parent.name.text;
            current = current.parent.parent;
            if (method === "catch" || (method === "then" && current.arguments.length > 1)) handled = true;
          }
          if (!handled) unhandled.push(`${dir}/${name}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
    }
  }
  assert.ok(calls >= 12, `found only ${calls} calls`);
  assert.deepEqual(unhandled, []);
});

// A lazy chunk is fetched from the packaged server, which can be busy for half a
// minute after a start: the first copy and the title bar's buttons hung on it (#373).
test("copy and the window controls load no chunk on first use", () => {
  for (const [name, specifier] of [
    ["lib/clipboard.ts", "@tauri-apps/plugin-clipboard-manager"],
    ["lib/desktop-window.ts", "@tauri-apps/api/window"],
  ]) {
    const text = readFileSync(join(root, name), "utf8");
    assert.doesNotMatch(text, /\bimport\(/, name);
    assert.ok(text.includes(`from "${specifier}"`), `${name} imports ${specifier} statically`);
  }
});
