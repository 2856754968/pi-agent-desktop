import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("./ChatWindow.tsx", import.meta.url), "utf8");
const hookSource = await readFile(new URL("../hooks/useAgentSession.ts", import.meta.url), "utf8");

test("renders temporary notices once at the top right of the chat column", () => {
  const noticeShelfUsages = source.match(/<NoticeShelf notices=\{notices\}/g) ?? [];

  assert.equal(noticeShelfUsages.length, 1);
  assert.match(
    source,
    /position: "absolute",\s*top: 12,\s*bottom: "calc\(var\(--chat-composer-inset, 0px\) \+ 12px\)",\s*alignItems: "flex-start",\s*left: 0,\s*right: isMobile \? 0 : CHAT_MINIMAP_WIDTH,[\s\S]*?justifyContent: "flex-end",[\s\S]*?<NoticeShelf notices=\{notices\} floating onPauseChange=\{setNoticePaused\} \/>/,
  );
});

test("pauses only for a visible notice", () => {
  assert.match(
    hookSource,
    /noticeState\.visible\.some\(\(notice\) => notice\.id === pausedNoticeId\)\) return/,
  );
});

test("lets keyboard users pause and scroll long notices", () => {
  assert.match(source, /onFocus=\{\(\) => onPauseChange\?\.\(notice\.id\)\}/);
  assert.match(source, /onBlur=\{\(event\) => \{\s*if \(!event\.currentTarget\.matches\(":hover"\)\) onPauseChange\?\.\(null\)/);
  assert.match(source, /onMouseLeave=\{\(event\) => \{\s*if \(!event\.currentTarget\.contains\(document\.activeElement\)\) onPauseChange\?\.\(null\)/);
  assert.match(source, /<span\s+tabIndex=\{0\}\s+style=\{\{[^}]*overflowY: "auto"/);
});

test("keeps the floating notices above the composer, scrolling when they do not fit (#1780)", () => {
  // The shelf floats inside the transcript's box, which ends where the composer
  // starts. Anchored to the whole chat column, a stack of tall notices ran over
  // the composer on a phone and took its taps.
  const transcriptBox = source.indexOf('<div ref={chatContentRegionRef} className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">');
  const shelf = source.indexOf("<NoticeShelf notices={notices} floating");
  const composer = source.indexOf("{chatInputElement}");
  assert.ok(transcriptBox !== -1 && shelf > transcriptBox && shelf < composer);
  const wrapper = source.slice(source.lastIndexOf("<div", shelf), shelf);
  assert.ok(source.includes('region.style.setProperty("--chat-composer-inset", `${next}px`)'));
  assert.match(wrapper, /position: "absolute",\s*top: 12,\s*bottom: "calc\(var\(--chat-composer-inset, 0px\) \+ 12px\)",/);

  // The floating shelf is capped to that box and scrolls; its cards keep their
  // own height instead of being squeezed to the minimum.
  const shelfBody = source.slice(source.indexOf("function NoticeShelf("));
  assert.match(shelfBody, /\.\.\.\(floating \? \{\s*maxHeight: "100%",\s*overflowY: "auto",/);
  assert.match(shelfBody, /className=\{`notice-shelf-item[\s\S]*?flexShrink: 0,/);
});
