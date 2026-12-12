import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { getCtx } from "@/lib/permissions/ctx";
import { getSpace } from "@/lib/wiki/spaces";
import { listStalePages } from "@/lib/wiki/stale";
import { listReviewQueue } from "@/lib/wiki/verification";
import * as workspaceService from "@/lib/workspaces/service";
import { ReviewClient } from "./review-client";

type Props = { params: Promise<{ ws: string; space: string }> };

export const instant = false;

/** Review queue (C1): pages in this space due for re-verification or stale. Space admins only. */
export default async function ReviewQueuePage({ params }: Props) {
  const { ws, space: spaceParam } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const space = await getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());
  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("wikiPage")]);
  const isAdmin = space.access === "admin";
  const items = isAdmin ? await listReviewQueue(ctx, workspace.id, space.key).catch(() => []) : [];
  const stale = isAdmin ? await listStalePages(ctx, workspace.id, space.key).catch(() => []) : [];
  const base = `/w/${ws}/wiki/${space.key}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, t("reviewQueue")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("reviewQueue")} meta={t("reviewQueueHint")} />
        {isAdmin ? (
          <ReviewClient workspaceId={workspace.id} spaceKey={space.key} base={base} items={items} stale={stale} />
        ) : (
          <EmptyState title={t("reviewNotAdmin")} />
        )}
      </div>
    </>
  );
}
