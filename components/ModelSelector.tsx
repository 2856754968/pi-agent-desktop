"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/hooks/useI18n";
import { useIsMobile } from "@/hooks/useIsMobile";
import { isImeComposing } from "@/lib/ime";
import { SelectorRow } from "./SelectorRow";
import { ModelIcon } from "./ProviderIcon";
import { modelDescription } from "@/lib/model-description";

export interface ModelSelectorOption {
  provider: string;
  /** The provider's display name (DeepSeek, not deepseek); the id when it has none (M4). */
  providerName?: string;
  modelId: string;
  name: string;
}

interface ModelSelectorProps {
  options: ModelSelectorOption[];
  value?: { provider: string; modelId: string } | null;
  onChange: (provider: string, modelId: string) => void;
  onClear?: () => void;
  emptyLabel?: string;
  selectedLabel?: string;
  disabled?: boolean;
  busy?: boolean;
  isAutoSelection?: boolean;
  ariaLabel?: string;
  variant?: "toolbar" | "field";
  placement?: "up" | "auto";
  /** The model new sessions start with; its row gets a filled star. */
  defaultValue?: { provider: string; modelId: string } | null;
  /** Shows a star on every row that saves it as the default. */
  onSetDefault?: (provider: string, modelId: string) => void;
}

const MODEL_FILTER_THRESHOLD = 8;
const MODEL_CHUNK = 32;

// Keep native scrolling and variable row heights. Defer distant chunks until
// first approach, or mount immediately when keyboard navigation targets one.
function ModelChunk({ options, targeted, render }: {
  options: ModelSelectorOption[];
  targeted: boolean;
  render: (option: ModelSelectorOption) => React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    if (targeted) { setSeen(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setSeen(true);
    }, { root: ref.current.closest(".app-menu-list"), rootMargin: "640px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen, targeted]);
  return <div ref={ref} style={seen || targeted ? undefined : { height: options.length * 48 }}>
    {(seen || targeted) && options.map(render)}
  </div>;
}
const MODEL_OPTION_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareModelOptions(a: ModelSelectorOption, b: ModelSelectorOption): number {
  return MODEL_OPTION_COLLATOR.compare(a.name || a.modelId, b.name || b.modelId)
    || MODEL_OPTION_COLLATOR.compare(a.provider, b.provider)
    || MODEL_OPTION_COLLATOR.compare(a.modelId, b.modelId);
}

export function filterModelOptions(options: ModelSelectorOption[], query: string): ModelSelectorOption[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/);
  if (!terms[0]) return options;

  return options.filter((option) => {
    const text = `${option.name} ${option.modelId} ${option.provider} ${option.providerName ?? ""} ${option.provider}/${option.modelId}`
      .toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
}

export function ModelSelector({
  options,
  value,
  onChange,
  onClear,
  emptyLabel,
  selectedLabel,
  disabled = false,
  busy = false,
  isAutoSelection = false,
  ariaLabel,
  variant = "toolbar",
  placement = "up",
  defaultValue,
  onSetDefault,
}: ModelSelectorProps) {
  const { t, locale } = useI18n();
  const isMobile = useIsMobile();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<{ top: number; right: number; bottom: number; left: number; width: number } | null>(null);
  const [filter, setFilter] = useState("");
  const [collapsedProviders, setCollapsedProviders] = useState<ReadonlySet<string>>(() => new Set());
  const locked = disabled || busy;
  const sortedOptions = useMemo(() => [...options].sort(compareModelOptions), [options]);
  const grouped = sortedOptions.some((option) => option.provider !== sortedOptions[0]?.provider);
  const searching = Boolean(filter.trim());
  const [cursor, setCursor] = useState(-1);
  const filteredOptions = useMemo(() => filterModelOptions(sortedOptions, filter), [sortedOptions, filter]);
  const showFilter = sortedOptions.length > MODEL_FILTER_THRESHOLD;
  const modelsByProvider: { provider: string; label: string; options: ModelSelectorOption[] }[] = [];

  for (const option of filteredOptions) {
    const group = modelsByProvider.find((item) => item.provider === option.provider);
    if (group) group.options.push(option);
    else modelsByProvider.push({ provider: option.provider, label: option.providerName || option.provider, options: [option] });
  }

  const visibleModels = modelsByProvider.flatMap(group =>
    searching || !collapsedProviders.has(group.provider) ? group.options : []);
  const highlighted = open ? visibleModels[cursor] : undefined;
  const activeId = panelId + "-highlight";
  useLayoutEffect(() => {
    if (highlighted) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
    if (!open) setCursor(-1);
  }, [highlighted, open, activeId]);

  const currentName = selectedLabel ?? (value
    ? sortedOptions.find((option) => option.modelId === value.modelId && option.provider === value.provider)?.name ?? value.modelId
    : emptyLabel ?? (sortedOptions.length > 0 ? t("chat.selectModel") : t("chat.noModels")));
  const buttonTitle = busy ? t("chat.switchingModel") : locked ? currentName : sortedOptions.length > 0 || onClear ? t("chat.changeModel") : t("chat.noAvailableModels");

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        rootRef.current && !rootRef.current.contains(event.target as Node)
        && panelRef.current && !panelRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setFilter("");
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!locked) return;
    setOpen(false);
    setFilter("");
  }, [locked]);

  // The composer toolbar draws every control icon at 14px; the form field keeps its smaller glyph.
  const chipIconSize = variant === "field" ? 11 : 14;

  const buttonStyle: CSSProperties = variant === "field"
    ? {
        display: "flex",
        alignItems: "center",
        gap: 7,
        width: "100%",
        minWidth: 0,
        height: 34,
        padding: "0 9px",
        overflow: "hidden",
        border: "var(--hairline) solid var(--border)",
        borderRadius: "var(--radius-sm)",
        background: locked ? "var(--bg-panel)" : "var(--bg)",
        color: locked ? "var(--text-dim)" : "var(--text)",
        cursor: locked ? "default" : "pointer",
        fontSize: "var(--fs-caption)",
        textAlign: "left",
      }
    : {
        display: "flex",
        alignItems: "center",
        justifyContent: isMobile ? "flex-start" : undefined,
        gap: 6,
        width: isMobile ? "100%" : undefined,
        maxWidth: isMobile ? "100%" : 220,
        height: 32,
        padding: isMobile ? "8px 10px" : "8px 12px",
        overflow: "hidden",
        border: "none",
        borderRadius: "var(--radius-md)",
        background: open ? "var(--bg-hover)" : "none",
        color: "var(--text-muted)",
        cursor: locked ? "not-allowed" : "pointer",
        fontSize: "var(--fs-caption)",
        opacity: locked ? 0.5 : 1,
        transition: "background var(--dur-fast) var(--ease-native), color var(--dur-fast) var(--ease-native)",
      };

  const choose = (option: ModelSelectorOption) => {
    const active = option.modelId === value?.modelId && option.provider === value?.provider;
    setOpen(false);
    setFilter("");
    if (!active || isAutoSelection) onChange(option.provider, option.modelId);
  };

  const saveDefault = (option: ModelSelectorOption) => {
    onSetDefault?.(option.provider, option.modelId);
  };

  return (
    <div
      ref={rootRef}
      className={`model-selector is-${variant}${locked ? " is-disabled" : ""}`}
      style={{ position: "relative", width: variant === "field" || isMobile ? "100%" : undefined, minWidth: 0, flex: variant === "toolbar" && isMobile ? "1 1 auto" : undefined }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open || isImeComposing(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setFilter("");
        setOpen(false);
        triggerRef.current?.focus();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel ?? buttonTitle}
        aria-haspopup={grouped ? "dialog" : "listbox"}
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        aria-busy={busy || undefined}
        disabled={locked}
        title={buttonTitle}
        style={buttonStyle}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width });
          if (open) setFilter("");
          else setCollapsedProviders(new Set());
          setOpen(!open);
        }}
        onMouseEnter={(event) => {
          if (locked) return;
          event.currentTarget.style.background = "var(--bg-hover)";
          event.currentTarget.style.color = "var(--text)";
        }}
        onMouseLeave={(event) => {
          if (locked) {
            event.currentTarget.style.background = variant === "field" ? "var(--bg-panel)" : "none";
            event.currentTarget.style.color = variant === "field" ? "var(--text-dim)" : "var(--text-muted)";
            return;
          }
          event.currentTarget.style.background = open ? "var(--bg-hover)" : variant === "field" ? "var(--bg)" : "none";
          event.currentTarget.style.color = variant === "field" ? "var(--text)" : "var(--text-muted)";
        }}
      >
        {busy ? (
          <svg width={chipIconSize} height={chipIconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ animation: "spin 0.8s linear infinite", flexShrink: 0 }} aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          </svg>
        ) : value ? (
          <ModelIcon provider={value.provider} modelId={value.modelId} name={currentName} size={chipIconSize} />
        ) : (
          <svg width={chipIconSize} height={chipIconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={variant === "field" ? 2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <rect x="9" y="9" width="6" height="6" />
            <line x1="9" y1="1" x2="9" y2="4" /><line x1="15" y1="1" x2="15" y2="4" />
            <line x1="9" y1="20" x2="9" y2="23" /><line x1="15" y1="20" x2="15" y2="23" />
            <line x1="20" y1="9" x2="23" y2="9" /><line x1="20" y1="14" x2="23" y2="14" />
            <line x1="1" y1="9" x2="4" y2="9" /><line x1="1" y1="14" x2="4" y2="14" />
          </svg>
        )}
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentName}</span>
        {variant === "field" && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, color: "var(--text-dim)" }}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        )}
      </button>

      {open && anchorRect && (() => {
        const viewportTop = window.visualViewport?.offsetTop ?? 0;
        const viewportLeft = window.visualViewport?.offsetLeft ?? 0;
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
        // A trigger the keyboard covers (a Settings field) still gets a
        // panel ending above the keyboard.
        const aboveEnd = Math.min(anchorRect.top - 6, viewportTop + viewportHeight - 8);
        const spaceAbove = aboveEnd - viewportTop - 8;
        const spaceBelow = viewportTop + viewportHeight - anchorRect.bottom - 6 - 8;
        const openAbove = placement === "up" || spaceAbove > spaceBelow;
        const maxHeight = Math.max(120, Math.min(openAbove ? spaceAbove : spaceBelow, viewportHeight * 0.6));
        // Keep placement independent of the native-popover animation's transform.
        const verticalPosition: CSSProperties = openAbove
          ? { top: aboveEnd, translate: "0 -100%" }
          : { top: anchorRect.bottom + 6 };
        const horizontalPosition: CSSProperties = isMobile
          ? { left: viewportLeft + 8, width: Math.max(0, viewportWidth - 16) }
          : { left: anchorRect.left, width: "max-content", minWidth: anchorRect.width, maxWidth: Math.max(anchorRect.width, viewportWidth - anchorRect.left - 8) };

        return (
          <div
            ref={panelRef}
            className="native-popover app-menu"
            id={panelId}
            role={grouped ? "dialog" : "listbox"}
            aria-label={ariaLabel ?? buttonTitle}
            style={{
              position: "fixed",
              ...verticalPosition,
              ...horizontalPosition,
              zIndex: 500,
              display: "flex",
              flexDirection: "column",
              maxHeight,
              overflow: "hidden",
              border: "var(--hairline) solid var(--border)",
              borderRadius: "var(--radius-md)",
              background: "var(--bg)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {showFilter && (
              <div style={{ flexShrink: 0, padding: "6px 8px", borderBottom: "var(--hairline) solid var(--border)" }}>
                <input
                  value={filter}
                  aria-activedescendant={highlighted ? activeId : undefined}
                  onChange={(event) => {
                    setFilter(event.target.value);
                    setCursor(-1);
                    panelRef.current?.querySelector(".app-menu-list")?.scrollTo(0, 0);
                  }}
                  onKeyDown={(event) => {
                    if (isImeComposing(event) || !visibleModels.length) return;
                    const count = visibleModels.length;
                    if (event.key === "ArrowDown") setCursor((cursor + 1) % count);
                    else if (event.key === "ArrowUp") setCursor(cursor <= 0 ? count - 1 : cursor - 1);
                    else if (event.key === "Enter") choose(highlighted ?? visibleModels[0]);
                    else return;
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  placeholder={t("chat.filterModels")}
                  aria-label={t("chat.filterModels")}
                  // On phones, focusing the filter opens the on-screen keyboard,
                  // which shrinks the viewport and pushes the list off-screen
                  // before the user has decided to filter. Tap to filter instead.
                  autoFocus={!isMobile}
                  autoComplete="off"
                  spellCheck={false}
                  style={{
                    boxSizing: "border-box",
                    width: "100%",
                    minWidth: isMobile ? 0 : 220,
                    padding: "5px 8px",
                    border: "var(--hairline) solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    outline: "none",
                    background: "var(--bg)",
                    color: "var(--text)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "var(--fs-micro)",
                  }}
                />
              </div>
            )}
            <div className="app-menu-list">
              {onClear && !searching && (
                <div role={grouped ? "listbox" : undefined} aria-label={grouped ? emptyLabel ?? "Default" : undefined}>
                  <SelectorRow active={!value} gutter={Boolean(onSetDefault)} onSelect={() => {
                    setOpen(false);
                    setFilter("");
                    onClear();
                  }}>
                    <OptionLabel label={emptyLabel ?? "Default"} />
                  </SelectorRow>
                </div>
              )}
              {modelsByProvider.length === 0 ? (
                <div style={{ padding: "8px 12px", color: "var(--text-dim)", fontSize: "var(--fs-caption)", whiteSpace: "nowrap" }}>
                  {searching ? t("chat.noMatchingModels") : "No available models"}
                </div>
              ) : modelsByProvider.map((group) => {
                const expanded = searching || !collapsedProviders.has(group.provider);
                const groupId = `${panelId}-${group.provider}`;
                const renderOption = (option: ModelSelectorOption) => (
                  <SelectorRow
                    key={`${option.provider}:${option.modelId}`}
                    optionId={highlighted === option ? activeId : undefined}
                    highlighted={highlighted === option}
                    active={option.modelId === value?.modelId && option.provider === value?.provider}
                    onSelect={() => choose(option)}
                    star={onSetDefault ? {
                      isDefault: option.modelId === defaultValue?.modelId && option.provider === defaultValue?.provider,
                      saveLabel: t("chat.saveDefaultModel"),
                      defaultLabel: t("chat.defaultModel"),
                      onSave: () => saveDefault(option),
                    } : undefined}
                  >
                    <ModelIcon provider={option.provider} modelId={option.modelId} name={option.name} />
                    <span className="model-option-copy"><OptionLabel label={option.name} />
                      <span className="model-option-description">{modelDescription(option.modelId, option.name, locale) ?? t("effects.customModel")}</span>
                    </span>
                  </SelectorRow>
                );
                return <div key={group.provider}>
                  {grouped && (
                    <button type="button" className="model-provider-toggle" aria-expanded={expanded} aria-controls={groupId} disabled={searching}
                      onClick={() => setCollapsedProviders((current) => {
                        const next = new Set(current);
                        if (next.has(group.provider)) next.delete(group.provider);
                        else next.add(group.provider);
                        return next;
                      })}>
                      <span>{group.label}</span>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                  )}
                  <div id={groupId} role={grouped ? "listbox" : undefined} aria-label={grouped ? group.label : undefined} hidden={!expanded}>
                    {expanded && (visibleModels.length <= 160 ? group.options.map(renderOption) :
                      Array.from({ length: Math.ceil(group.options.length / MODEL_CHUNK) }, (_, index) => {
                        const chunk = group.options.slice(index * MODEL_CHUNK, (index + 1) * MODEL_CHUNK);
                        return <ModelChunk key={filter + ":" + index} options={chunk} render={renderOption}
                          targeted={!!highlighted && chunk.includes(highlighted)} />;
                      }))}
                  </div>
                </div>;
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function OptionLabel({ label }: { label: string }) {
  return <span title={label} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>;
}
