"use client";

import { FileText, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { toggleStarAction } from "@/app/actions/projects";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { PageCard } from "@/components/wiki/page-card";
import { SpaceCard } from "@/components/wiki/space-card";
import { cn } from "@/lib/utils";
import { type PageItem, type SpaceItem, WikiHomeActions } from "./wiki-home-actions";

export type DraftItem = { pageId: string; spaceKey: string; title: string; updated: string };

type WikiHomeClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaces: SpaceItem[];
  pages: PageItem[];
  drafts: DraftItem[];
  /** Pages the caller starred (already ACL-filtered by the server). */
  starredPages: { id: string; title: string; spaceKey: string }[];
  currentUserName: string;
  isOwner: boolean;
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function WikiHomeClient({
  workspaceSlug,
  workspaceId,
  spaces,
  pages,
  drafts,
  starredPages,
  currentUserName,
  isOwner,
}: WikiHomeClientProps) {
  const router = useRouter();
  const t = useTranslations("wikiHome");
  const nav = useTranslations("nav");
  const terr = useTranslations("errors");
  const [stars, setStars] = React.useState<ReadonlySet<string>>(
    () => new Set(spaces.filter((space) => space.starred).map((space) => space.id)),
  );
  const [pending, setPending] = React.useState(false);

  const toggleStar = async (space: SpaceItem) => {
    if (pending) return;
    setPending(true);
    try {
      const result = await toggleStarAction({ workspaceId, targetType: "space", targetId: space.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setStars((current) => {
        const next = new Set(current);
        if (result.data.starred) next.add(space.id);
        else next.delete(space.id);
        return next;
      });
      toast.success(result.data.starred ? t("starredToast", { name: space.name }) : t("unstarredToast", { name: space.name }));
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setPending(false);
    }
  };

  const openSpace = (spaceKey: string) => router.push(`/w/${workspaceSlug}/wiki/${spaceKey}`);
  const openPage = (pageId: string) => {
    const page = pages.find((item) => item.id === pageId);
    if (page) router.push(`/w/${workspaceSlug}/wiki/${page.spaceKey}/${pageId}`);
  };

  const starredSpaces = spaces.filter((space) => stars.has(space.id));
  const recentPages = [...pages].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 4);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title={nav("wiki")}
        meta={t("spaceCount", { count: spaces.length })}
        actions={
          <WikiHomeActions workspaceSlug={workspaceSlug} workspaceId={workspaceId} spaces={spaces} pages={pages} isOwner={isOwner} />
        }
      />

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>{t("spaces")}</h2>
        {spaces.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {spaces.map((space) => (
              <div key={space.id} className="relative">
                <SpaceCard
                  name={space.name}
                  spaceKey={space.key}
                  description={space.description}
                  pageCount={space.pageCount}
                  updatedAt={space.updated}
                  onOpen={() => openSpace(space.key)}
                />
                <button
                  type="button"
                  disabled={pending}
                  aria-busy={pending || undefined}
                  aria-label={stars.has(space.id) ? t("unstar", { name: space.name }) : t("star", { name: space.name })}
                  aria-pressed={stars.has(space.id)}
                  onClick={() => void toggleStar(space)}
                  className="absolute top-3 right-11 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Star className={cn("size-4", stars.has(space.id) && "fill-current text-primary")} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title={t("noSpaces")} />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>{t("starred")}</h2>
          {starredSpaces.length || starredPages.length ? (
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
              {starredSpaces.map((space) => (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => openSpace(space.key)}
                  className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                >
                  <Star className="size-4 text-primary" />
                  <span className="font-medium">{space.name}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{space.key}</span>
                </button>
              ))}
              {starredPages.map((page) => (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => router.push(`/w/${workspaceSlug}/wiki/${page.spaceKey}/${page.id}`)}
                  className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                >
                  <FileText className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{page.title}</span>
                  <span className="font-mono text-xs text-muted-foreground">{page.spaceKey}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title={t("starHint")} />
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>{t("myDrafts")}</h2>
          {drafts.length ? (
            <div className="grid gap-3">
              {drafts.map((draft) => (
                <PageCard
                  key={draft.pageId}
                  title={draft.title}
                  author={currentUserName}
                  updatedAt={draft.updated}
                  draft
                  onOpen={() => router.push(`/w/${workspaceSlug}/wiki/${draft.spaceKey}/${draft.pageId}/edit`)}
                />
              ))}
            </div>
          ) : (
            <EmptyState title={t("draftsHint")} />
          )}
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>{t("recentlyUpdated")}</h2>
        {recentPages.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {recentPages.map((page) => (
              <PageCard
                key={page.id}
                title={page.title}
                excerpt={page.excerpt}
                author={page.author}
                authorId={page.authorId}
                authorAvatarUrl={page.authorAvatarUrl}
                updatedAt={page.updated}
                onOpen={() => openPage(page.id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState title={t("recentHint")} />
        )}
      </section>
    </div>
  );
}
