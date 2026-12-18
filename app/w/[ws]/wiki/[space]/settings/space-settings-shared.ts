import type { SpaceMember } from "@/components/wiki/space-access-table";

export const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export type ArchivedPageSummary = { id: string; title: string };

export type TemplateSummary = { id: string; name: string; description: string | null; isBuiltin: boolean };

export type SpaceSettingsClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  description: string;
  icon: string;
  defaultAccess: "none" | "view" | "edit";
  members: SpaceMember[];
  archivedPages: ArchivedPageSummary[];
  archived: boolean;
  canManage: boolean;
  canManageTemplates: boolean;
  templates: TemplateSummary[];
};
