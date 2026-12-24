import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { listReactionTargets } from "@/lib/admin/service";
import { requireAdminPage } from "../../_guard";
import { AdminReactionsClient } from "./reactions-client";

export const instant = false;

type Props = { searchParams: Promise<{ ws?: string }> };

export default async function AdminReactionsPage({ searchParams }: Props) {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const { ws } = await searchParams;
  const { workspaces, selected, projects } = await listReactionTargets(ctx, ws);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("reactionSettings")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("reactionSettings")} meta={t("reactionMeta")} />
        <AdminReactionsClient
          workspaces={workspaces.map((row) => ({ slug: row.slug, name: row.name }))}
          selectedSlug={selected?.slug ?? null}
          workspaceId={selected?.id ?? null}
          projects={projects}
        />
      </div>
    </>
  );
}
