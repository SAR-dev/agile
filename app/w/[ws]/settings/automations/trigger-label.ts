"use client";

import { useTranslations } from "next-intl";

/** Translated trigger name; message keys cannot contain dots. Unknown values show as stored. */
export function useTriggerLabel(): (trigger: string) => string {
  const t = useTranslations("workspace.automationTriggers");
  return (trigger) => {
    const key = trigger.replaceAll(".", "_") as "manual";
    return t.has(key) ? t(key) : trigger;
  };
}
