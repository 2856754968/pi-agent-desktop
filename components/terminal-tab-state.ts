export interface TerminalTab {
  id: string;
  cwd: string;
  /** Which of its folder's terminals this is, shown as "name (2)" from the second on. Fixed for the tab's life. */
  n: number;
  restored?: boolean;
  closing?: "close" | "restart";
}

export const TERMINAL_TABS_KEY = "pi-web:terminal-tabs";

export function newTerminalTab(cwd: string, n = 1): TerminalTab {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { id, cwd, n };
}

/** The lowest number no open terminal of `cwd` has, so a closed terminal's number is used again. */
export function nextTerminalNumber(tabs: readonly TerminalTab[], cwd: string): number {
  let n = 1;
  while (tabs.some((tab) => tab.cwd === cwd && tab.n === n)) n += 1;
  return n;
}

export function terminalTabLabel(tab: TerminalTab, folderName: string): string {
  return tab.n > 1 ? `${folderName} (${tab.n})` : folderName;
}

export type TerminalPosition = "right" | "bottom";

export interface SavedTerminalTabs {
  tabs: TerminalTab[];
  /** The terminal selected in the right panel. */
  activeId: string | null;
  /** Whether the right panel was open. */
  open: boolean;
  /** The terminal selected in the bottom dock. */
  dockActiveId: string | null;
  dockOpen: boolean;
}

/** Data saved before the bottom dock existed has no dock fields and loads with the dock closed. */
export function restoreTerminalTabs(raw: string | null): SavedTerminalTabs {
  try {
    const saved = JSON.parse(raw ?? "null");
    const tabs: TerminalTab[] = [];
    for (const tab of Array.isArray(saved?.tabs) ? saved.tabs : []) {
      if (tab && typeof tab.id === "string" && /^[a-f0-9]{32}$/.test(tab.id)
        && typeof tab.cwd === "string" && tab.cwd.trim()
        && !tabs.some((existing) => existing.id === tab.id)) {
        // Tabs saved before a folder could have several terminals have no number: each was its folder's only one.
        tabs.push({ id: tab.id, cwd: tab.cwd, n: Number.isSafeInteger(tab.n) && tab.n > 0 ? tab.n : 1, restored: true });
      }
    }
    const known = (id: unknown) => tabs.find((tab) => tab.id === id)?.id ?? null;
    return {
      tabs,
      activeId: known(saved?.activeId),
      open: saved?.open === true,
      dockActiveId: known(saved?.dockActiveId),
      dockOpen: saved?.dockOpen === true,
    };
  } catch {
    return { tabs: [], activeId: null, open: false, dockActiveId: null, dockOpen: false };
  }
}
