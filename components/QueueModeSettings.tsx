"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { AppSelect } from "./AppSelect";

const MODE_KEYS = ["steeringMode", "followUpMode"] as const;
type ModeKey = typeof MODE_KEYS[number];
type QueueModes = Record<ModeKey, "one-at-a-time" | "all">;

export function QueueModeSettings() {
  const { t } = useI18n();
  const [modes, setModes] = useState<QueueModes | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/queue-modes", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const settings: QueueModes = await response.json();
        if (!controller.signal.aborted) setModes(settings);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  async function save(key: ModeKey, mode: string) {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/queue-modes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: mode }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setModes(await response.json());
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const options = [
    { value: "one-at-a-time", label: t("settings.queueMode.one-at-a-time") },
    { value: "all", label: t("settings.queueMode.all") },
  ];

  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{t("settings.queueModes")}</h3>
      <p className="settings-general-description" id="settings-queue-modes-hint">{t("settings.queueModesHint")}</p>
      <div className="settings-option-list">
        {MODE_KEYS.map((key) => {
          const label = t(`chat.${key}`);
          return (
            <div key={key} className="settings-option">
              <span className="settings-option-text"><span className="settings-option-title">{label}</span></span>
              <AppSelect
                aria-label={label}
                aria-describedby="settings-queue-modes-hint"
                value={modes?.[key] ?? ""}
                options={options}
                disabled={!modes || saving}
                onValueChange={(value) => void save(key, value)}
              />
            </div>
          );
        })}
      </div>
      {failed && <p role="alert" className="settings-general-error">{t("settings.queueModesFailed")}</p>}
    </section>
  );
}
