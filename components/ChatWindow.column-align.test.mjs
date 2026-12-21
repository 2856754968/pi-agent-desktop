import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const chatWindow = await readFile(new URL("./ChatWindow.tsx", import.meta.url), "utf8");
const chatInput = await readFile(new URL("./ChatInput.tsx", import.meta.url), "utf8");

const constant = (name) => Number(chatWindow.match(new RegExp(`const ${name} = (\\d+);`))[1]);

test("the composer's column centres in the transcript's box, its scrollbar gutter included (#1991)", () => {
  // Desktop mirrors the measured track instead of depending on WebKit's
  // scrollbar-gutter support. Neither column reserves space for a minimap.
  assert.equal(constant("CHAT_MINIMAP_WIDTH"), 0);
  assert.ok(chatWindow.includes('const CHAT_COLUMN_PADDING = "var(--chat-column-padding, 16px)";'));
  assert.ok(!chatWindow.includes("${CHAT_COLUMN_PADDING}px"));
  assert.ok(chatWindow.includes("probe.offsetWidth - probe.clientWidth"));
  assert.ok(chatWindow.includes("paddingLeft: scrollbarGutter > 0 ? scrollbarGutter : undefined"));
  assert.ok(chatWindow.includes("paddingInline: scrollbarGutter"));
  assert.ok(chatWindow.includes("right: isMobile ? 0 : CHAT_MINIMAP_WIDTH"));
  assert.ok(chatInput.includes('padding: compact ? 0 : "0 var(--chat-column-padding, 16px) 8px"'));
  assert.doesNotMatch(chatWindow + chatInput, /--chat-scrollbar/);
});
