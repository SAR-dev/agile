import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProjectChatFullRoute } from "@/components/projects/project-chat-full";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as aiSettings from "@/lib/ai/settings-service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export default async function ChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const [{ ws }, { project }] = await Promise.all([params, searchParams]);
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const aiConfig = await aiSettings.getSettings(workspace.id);
  if (!aiConfig.enabled || !can(ctx, "ai:use", { workspaceId: workspace.id })) notFound();
  const t = await getTranslations("projectChat");
  // Only a hint for the picker: a project the person cannot use shows as "No project".
  const initial = typeof project === "string" ? project : undefined;
  return (
    <>
      <ShellBreadcrumb items={[workspace.name, t("generalTitle")]} />
      <ProjectChatFullRoute key={initial ?? ""} workspaceSlug={workspace.slug} initialProjectKey={initial} />
    </>
  );
}
