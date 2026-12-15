"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useChatEffect } from "./useChatEffects";

/** A transient overlay, never a change to the user's pinned sidebar state. */
export function useSidebarPeek(collapsed: boolean) {
  const preference = useChatEffect("sidebarPeek");
  const enabled = collapsed && preference === "on";
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!enabled) setVisible(false);
    return () => clearTimeout(timer.current);
  }, [enabled]);

  function enter(event: PointerEvent) {
    if (!enabled || event.pointerType !== "mouse" || event.buttons ||
        !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    clearTimeout(timer.current);
    if (!visible) timer.current = setTimeout(() => setVisible(true), 180);
  }

  function leave() {
    clearTimeout(timer.current);
    if (visible) timer.current = setTimeout(() => setVisible(false), 300);
  }

  return {
    enabled,
    visible: enabled && visible,
    hover: enabled ? { onPointerEnter: enter, onPointerLeave: leave } : {},
  };
}
