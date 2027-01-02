import type { LucideIcon } from "lucide-react";
import {
  GitBranch,
  HardDrive,
  KeyRound,
  ListChecks,
  Mail,
  MapPin,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Users,
  Waypoints,
  Webhook,
  Workflow,
} from "lucide-react";
import type { NavT, SidebarItem } from "@/components/shell/nav-items";

/** Workspace Settings sidebar entries, split from nav-items.ts to keep it under the ratchet. */
export function settingsSidebarItems({
  t,
  workspaceSlug,
  settingsItem,
}: {
  t: NavT;
  workspaceSlug: string;
  settingsItem: string;
}): SidebarItem[] {
  const base = `/w/${workspaceSlug}`;
  const item = (id: string, label: string, href: string, icon: LucideIcon): SidebarItem => ({
    id,
    label,
    href,
    icon,
    active: settingsItem === id,
  });
  return [
    item("general", t("general"), `${base}/settings`, SlidersHorizontal),
    item("members", t("members"), `${base}/settings/members`, Users),
    item("invites", t("invites"), `${base}/settings/invites`, Mail),
    item("statuses", t("statuses"), `${base}/settings/statuses`, ListChecks),
    item("types", t("types"), `${base}/settings/types`, Shapes),
    item("workflows", t("workflows"), `${base}/settings/workflows`, Waypoints),
    item("places", t("places"), `${base}/settings/places`, MapPin),
    item("tokens", t("tokens"), `${base}/settings/tokens`, KeyRound),
    item("git", t("git"), `${base}/settings/git`, GitBranch),
    item("webhooks", t("webhooks"), `${base}/settings/webhooks`, Webhook),
    item("automations", t("automations"), `${base}/settings/automations`, Workflow),
    item("storage", t("storage"), `${base}/settings/storage`, HardDrive),
    item("ai", t("ai"), `${base}/settings/ai`, Sparkles),
  ];
}
