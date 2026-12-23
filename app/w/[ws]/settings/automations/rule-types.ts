import type { RuleFormOptions } from "@/lib/automations/options";

export type RuleFormData = {
  statuses: { key: string; name: string }[];
  types: { key: string; name: string }[];
  options: RuleFormOptions;
};
