import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listMyDrafts, recentPages, starredSpaceIds } from "@/lib/wiki/read-model";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";
import type { PageItem, SpaceItem } from "./wiki-home-actions";
import { type DraftItem, WikiHomeClient } from "./wiki-home-client";

export const instant = false;

export default async function WikiHomePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [spaces, recent, drafts, starredIds, user, nav, tw, tc, locale] = await Promise.all([
    listSpaces(ctx, workspace.id),
    recentPages(ctx, workspace.id, 12),
    listMyDrafts(ctx, workspace.id),
    starredSpaceIds(ctx, workspace.id),
    db.select({ name: users.name }).from(users).where(eq(users.id, ctx.userId)).limit(1),
    getTranslations("nav"),
    getTranslations("wiki"),
    getTranslations("common"),
    getLocale(),
  ]);
  const starred = new Set(starredIds);

  const spaceItems: SpaceItem[] = spaces.map((space) => ({
    id: space.id,
    key: space.key,
    name: space.name,
    description: space.description ?? "",
    pageCount: space.pageCount,
    updated: formatDate(space.updatedAt, locale),
    starred: starred.has(space.id),
  }));

  const pageItems: PageItem[] = recent.map((page) => ({
    id: page.id,
    spaceKey: page.spaceKey,
    title: page.title,
    excerpt: page.excerpt ?? "",
    author: page.editorName ?? tc("unknown"),
    authorId: page.editorId ?? "",
    updated: formatDate(page.updatedAt, locale),
  }));

  const draftItems: DraftItem[] = drafts.map((draft) => ({
    pageId: draft.pageId,
    spaceKey: draft.spaceKey,
    title: draft.draftTitle ?? draft.pageTitle,
    updated: formatDate(draft.updatedAt, locale),
  }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki")]} />
      <WikiHomeClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaces={spaceItems}
        pages={pageItems}
        drafts={draftItems}
        currentUserName={user[0]?.name ?? tw("you")}
        isOwner={workspace.role === "owner"}
      />
    </>
  );
}
