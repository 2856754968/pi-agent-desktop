import { stripAnsi } from "@/lib/ansi";
import type { ExtensionWidgetItem } from "@/lib/types";

export function updateExtensionWidgets(
  widgets: ExtensionWidgetItem[],
  key: string,
  lines: string[] | undefined,
  placement: ExtensionWidgetItem["placement"] = "aboveEditor",
): ExtensionWidgetItem[] {
  if (lines === undefined) return widgets.filter((widget) => widget.key !== key);

  const updatedWidget = { key, lines, placement };
  const existingIndex = widgets.findIndex((widget) => widget.key === key);
  if (existingIndex === -1) return [...widgets, updatedWidget];

  return widgets.map((widget, index) => index === existingIndex ? updatedWidget : widget);
}

/**
 * pi's TUI draws nothing visible for a widget that renders no lines, or only
 * blank ones (extensions use one as a render hook, e.g. to reach
 * `requestRender`), so the web client shows no trigger for it either. A line
 * holding only whitespace or ANSI codes counts as blank, as the status line
 * already treats it.
 */
export function visibleExtensionWidgets(widgets: ExtensionWidgetItem[]): ExtensionWidgetItem[] {
  return widgets.filter((widget) => widget.lines.some((line) => stripAnsi(line).trim().length > 0));
}

interface ExtensionLayout {
  header: string[] | null;
  footer: string[] | null;
  widgets: ExtensionWidgetItem[];
}

export function visibleExtensionLayout(layout: ExtensionLayout, desktop: boolean): ExtensionLayout {
  const widgets = visibleExtensionWidgets(layout.widgets);
  if (!desktop) return { ...layout, widgets };

  // A null footer lets the desktop composer show its own extension status line.
  return {
    header: null,
    footer: null,
    widgets: widgets.filter((widget) => widget.key !== "pi-lens"),
  };
}
