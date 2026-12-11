import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { getSpace } from "@/lib/wiki/spaces";
import { listTemplates } from "@/lib/wiki/templates";
import * as workspaceService from "@/lib/workspaces/service";
import { TemplateEditorClient } from "./template-editor-client";

export const instant = false;

/** Template authoring (A7): reuse the page editor; only workspace owners may edit templates. */
export default async function TemplateEditorPage({ params }: { params: Promise<{ ws: string; space: string; templateId: string }> }) {
  const { ws, space: spaceParam, templateId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const space = await getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());

  if (!can(ctx, "workspace:manage", { workspaceId: workspace.id })) {
    redirect(`/w/${ws}/wiki/${space.key}/settings`);
  }

  const templates = await listTemplates(ctx, workspace.id).catch(() => notFound());
  const template = templates.find((item) => item.id === templateId && !item.isBuiltin);
  if (!template) notFound();

  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("spaceSettings")]);
  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, nav("settings"), t("editTemplateTitle")]} />
      <TemplateEditorClient
        workspaceId={workspace.id}
        backHref={`/w/${ws}/wiki/${space.key}/settings`}
        template={{ id: template.id, name: template.name, description: template.description ?? "", contentJson: template.contentJson }}
      />
    </>
  );
}
