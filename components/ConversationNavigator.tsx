"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useI18n } from "../hooks/useI18n";

export interface ConversationTurnLocation {
  index: number;
  question: string;
  answer: string | null;
}

interface Props {
  turns: ConversationTurnLocation[];
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  enabled?: boolean;
  onSelect: (index: number) => void;
}

function nearestTurnIndex(event: ReactPointerEvent<HTMLDivElement>, count: number): number {
  const rect = event.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(rect.height, 1)));
  return Math.min(count - 1, Math.round(ratio * (count - 1)));
}

export function ConversationNavigator({ turns, scrollContainerRef, contentRef, enabled = true, onSelect }: Props) {
  const { t } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [isHovering, setIsHovering] = useState(false);
  const [hasSpace, setHasSpace] = useState(false);
  const draggingRef = useRef(false);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const content = contentRef.current;
    let visible = false;

    let frame = 0;
    const updateActive = () => {
      frame = 0;
      if (!visible || !container) return;
      // Re-query once per frame: paging can replace rows without changing the
      // turn count. DOM order is transcript order, so only measure a search path.
      const anchors = container.querySelectorAll<HTMLElement>("[data-conversation-turn]");
      if (!anchors.length) return;
      const target = container.getBoundingClientRect().top + 28;
      let closest = 0;
      let distance = Infinity;
      let low = 0, high = anchors.length - 1;
      while (low <= high) {
        const mid = (low + high) >>> 1;
        const delta = anchors[mid].getBoundingClientRect().top - target;
        if (Math.abs(delta) < distance || (Math.abs(delta) === distance && mid < closest)) {
          closest = mid;
          distance = Math.abs(delta);
        }
        if (delta < 0) low = mid + 1;
        else high = mid - 1;
      }
      setActiveIndex(Number(anchors[closest].dataset.conversationTurn ?? 0));
    };
    const scheduleActive = () => {
      if (visible && !frame) frame = requestAnimationFrame(updateActive);
    };

    const updateLayout = () => {
      // The preferred text width is adjustable up to 2000px. A wide window
      // alone does not guarantee a free gutter next to the actual text column.
      const area = container?.getBoundingClientRect();
      const text = content?.getBoundingClientRect();
      visible = Boolean(enabled && turns.length >= 2 && area && text
        && area.width >= 1024 && text.left - area.left >= 64);
      setHasSpace(visible);
      if (visible) scheduleActive();
      else {
        setPreviewIndex(null);
        setIsHovering(false);
        draggingRef.current = false;
      }
    };
    updateLayout();
    if (!enabled || !container || !content || turns.length < 2) return;
    container.addEventListener("scroll", scheduleActive, { passive: true });
    const observer = new ResizeObserver(updateLayout);
    observer.observe(container);
    observer.observe(content);
    return () => {
      container.removeEventListener("scroll", scheduleActive);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [enabled, contentRef, scrollContainerRef, turns.length]);

  const selectFromPointer = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (turns.length === 0) return;
    const index = nearestTurnIndex(event, turns.length);
    setPreviewIndex(index);
    setActiveIndex(index);
    onSelect(index);
  }, [onSelect, turns.length]);

  const preview = previewIndex == null ? null : turns[previewIndex];
  // Keep the short-chat rhythm, but don't let long histories grow the track
  // past the viewport. Only the markings are sampled, never the pointer targets.
  const last = turns.length - 1;
  const tickPositions = useMemo(() => {
    const intervals = Math.min(60, last);
    const ticks = new Set<number>();
    for (let i = 0; i <= intervals; i++) ticks.add(Math.round(i * last / (intervals || 1)));
    if (activeIndex <= last) ticks.add(activeIndex);
    if (previewIndex !== null && previewIndex <= last) ticks.add(previewIndex);
    return Array.from(ticks);
  }, [last, activeIndex, previewIndex]);

  if (!enabled || !hasSpace || turns.length < 2) return null;

  return (
    <div
      className={`conversation-navigator${isHovering ? " is-hovering" : ""}`}
      style={{ height: Math.min(60, last) * 10 + 2, maxHeight: "70%" }}
      onPointerEnter={() => setIsHovering(true)}
      onPointerLeave={() => {
        setIsHovering(false);
        if (!draggingRef.current) setPreviewIndex(null);
      }}
    >
      {preview && (
        // Clicking the card jumps to its turn, like clicking the tick beside it.
        // It is not a tab stop: the track's arrow keys already move between turns.
        <button
          type="button"
          className="conversation-navigator-preview"
          tabIndex={-1}
          title={t("chat.conversationNavigatorJump")}
          onClick={() => {
            if (previewIndex == null) return;
            setActiveIndex(previewIndex);
            onSelect(previewIndex);
          }}
        >
          <span className="conversation-navigator-question">{preview.question}</span>
          <span className="conversation-navigator-answer">
            {preview.answer || "…"}
          </span>
          {/* Says what the ticks do, which they cannot show on their own. */}
          <span className="conversation-navigator-hint">
            {t("chat.conversationNavigatorHint", { current: (previewIndex ?? 0) + 1, total: turns.length })}
          </span>
        </button>
      )}
      <div
        className="conversation-navigator-track"
        role="slider"
        aria-label={t("chat.conversationNavigator")}
        aria-valuemin={1}
        aria-valuemax={turns.length}
        aria-valuenow={activeIndex + 1}
        tabIndex={0}
        onBlur={() => { if (!draggingRef.current) setPreviewIndex(null); }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const next = Math.max(0, Math.min(turns.length - 1, activeIndex + (event.key === "ArrowUp" ? -1 : 1)));
          setActiveIndex(next);
          setPreviewIndex(next);
          onSelect(next);
        }}
        onPointerDown={(event) => {
          draggingRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          selectFromPointer(event);
        }}
        onPointerMove={(event) => {
          const index = nearestTurnIndex(event, turns.length);
          setPreviewIndex(index);
          if (draggingRef.current && index !== activeIndex) {
            setActiveIndex(index);
            onSelect(index);
          }
        }}
        onPointerUp={(event) => {
          draggingRef.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { draggingRef.current = false; }}
      >
        {tickPositions.map((index) => {
          const previewDistance = previewIndex == null ? null : Math.abs(index - previewIndex);
          return (
            <span
              key={index}
              className={`conversation-navigator-tick${previewDistance === 1 ? " is-near-preview-1" : ""}${previewDistance === 2 ? " is-near-preview-2" : ""}${index === previewIndex ? " is-preview" : ""}${index === activeIndex ? " is-active" : ""}`}
              style={{ top: `calc(1px + (100% - 2px) * ${index / last})` }}
            />
          );
        })}
      </div>
    </div>
  );
}
