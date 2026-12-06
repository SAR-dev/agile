"use client";

import * as React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export type AiToggle = {
  id: string;
  label: string;
  description: string;
  defaultEnabled?: boolean;
};

const SAMPLE_SETTINGS: readonly AiToggle[] = [
  {
    id: "drafts",
    label: "Draft issue descriptions",
    description: "Suggest a first draft from the issue title and comments.",
    defaultEnabled: true,
  },
  { id: "labels", label: "Suggest labels", description: "Propose labels when an issue is created.", defaultEnabled: true },
  {
    id: "summaries",
    label: "Summarize long pages",
    description: "Show a short summary above wiki pages over 1,000 words.",
    defaultEnabled: false,
  },
  {
    id: "answers",
    label: "Answer questions from workspace search",
    description: "Use workspace content to answer questions in the search bar.",
    defaultEnabled: false,
  },
];

/** AI feature toggles for Settings > AI. Each row pairs a real label with a Radix Switch. */
export function AiSettingsSwitchRows({
  settings = SAMPLE_SETTINGS,
  onChange,
}: {
  settings?: readonly AiToggle[];
  onChange?: (id: string, enabled: boolean) => void;
}) {
  const [enabled, setEnabled] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(settings.map((setting) => [setting.id, setting.defaultEnabled ?? false])),
  );

  const toggle = (id: string, value: boolean) => {
    setEnabled((current) => ({ ...current, [id]: value }));
    onChange?.(id, value);
  };

  return (
    <div data-slot="ai-settings-switch-rows" className="rounded-lg border border-border bg-card px-4 py-1">
      {settings.map((setting) => (
        <div key={setting.id} className="flex items-center justify-between gap-4 border-b border-border/70 py-2 last:border-0">
          <span className="flex flex-col gap-0.5">
            <Label htmlFor={`ai-setting-${setting.id}`} className="text-sm">
              {setting.label}
            </Label>
            <span className="text-xs text-muted-foreground">{setting.description}</span>
          </span>
          <Switch
            id={`ai-setting-${setting.id}`}
            checked={enabled[setting.id] ?? false}
            onCheckedChange={(value) => toggle(setting.id, value === true)}
          />
        </div>
      ))}
    </div>
  );
}
