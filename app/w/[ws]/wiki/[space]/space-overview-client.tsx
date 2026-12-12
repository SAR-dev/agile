"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createPageAction, toggleSpaceWatchAction } from "@/app/actions/wiki-pages";
import { WatchButton } from "@/components/issues/watch-button";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageCard } from "@/components/wiki/page-card";
import { SpaceTreeClient, type TreePage } from "@/components/wiki/space-tree-client";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";

export type OverviewPage = TreePage & {
  excerpt: string;
  author: string;
  authorId: string;
  updated: string;
  /** ISO timestamp, used for sorting — the formatted `updated` string does not sort. */
  updatedAt: string;
};

type SpaceOverviewClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  description: string;
  pages: OverviewPage[];
  templates: WikiTemplate[];
  canEdit: boolean;
  canManage: boolean;
  /** Space watch subscription (C3/F9). */
  watching: boolean;
  watchCount: number;
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function SpaceOverviewClient({
  workspaceSlug,
  workspaceId,
  spaceKey,
  spaceName,
  description,
  pages,
  templates,
  canEdit,
  canManage,
  watching: initialWatching,
  watchCount: initialWatchCount,
}: SpaceOverviewClientProps) {
  const router = useRouter();
  const t = useTranslations("wikiSpace");
  const tw = useTranslations("wiki");
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pageName, setPageName] = React.useState("");
  const [templateId, setTemplateId] = React.useState("blank");
  const [creating, setCreating] = React.useState(false);
  const [watching, setWatching] = React.useState(initialWatching);
  const [watchCount, setWatchCount] = React.useState(initialWatchCount);

  const visible = pages.filter((page) => !page.archived);
  const topLevel = visible.filter((page) => !page.parentId);
  const recent = [...visible].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);

  const createPage = async () => {
    const title = pageName.trim();
    if (!title) {
      toast.error(t("nameRequired"));
      return;
    }
    setCreating(true);
    const result = await createPageAction({ workspaceId, spaceKey, title, parentId: null });
    if (!result.ok) {
      setCreating(false);
      toast.error(result.error.message);
      return;
    }
    setCreateOpen(false);
    setPageName("");
    toast.success(t("pageCreated"));
    router.push(`${base}/${result.data.id}/edit${templateId === "blank" ? "" : `?template=${templateId}`}`);
  };

  const card = (page: OverviewPage) => (
    <PageCard
      key={page.id}
      title={page.title}
      excerpt={page.excerpt}
      author={page.author}
      authorId={page.authorId}
      updatedAt={page.updated}
      onOpen={() => router.push(`${base}/${page.id}`)}
    />
  );

  return (
    <div className="flex gap-5 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className={SECTION_TITLE}>{tw("pageTreeAria")}</p>
        <SpaceTreeClient
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pages={pages}
          canEdit={canEdit}
          className="mt-2"
        />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <PageHeader
          title={spaceName}
          meta={t("meta", { key: spaceKey, count: visible.length })}
          actions={
            <>
              <WatchButton
                target="space"
                watching={watching}
                count={watchCount}
                onToggle={() => {
                  const next = !watching;
                  setWatching(next);
                  void toggleSpaceWatchAction({ workspaceId, spaceKey }).then((result) => {
                    if (!result.ok) {
                      setWatching(!next);
                      toast.error(result.error.message);
                      return;
                    }
                    setWatching(result.data.watching);
                    setWatchCount(result.data.count);
                    toast.success(result.data.watching ? t("watchingSpace") : t("stoppedWatchingSpace"));
                  });
                }}
              />
              {canManage ? (
                <>
                  <Button variant="secondary" onClick={() => router.push(`${base}/review`)}>
                    {t("reviewQueue")}
                  </Button>
                  <Button variant="secondary" onClick={() => router.push(`${base}/settings`)}>
                    {t("spaceSettings")}
                  </Button>
                </>
              ) : null}
              {canEdit ? (
                <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                  <DialogTrigger asChild>
                    <Button>{t("createPage")}</Button>
                  </DialogTrigger>
                  <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>{t("createPageTitle")}</DialogTitle>
                      <DialogDescription>{t("createPageDescription")}</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="page-name">{t("name")}</Label>
                      <Input
                        id="page-name"
                        placeholder={t("pageNamePlaceholder")}
                        value={pageName}
                        onChange={(event) => setPageName(event.target.value)}
                      />
                    </div>
                    <TemplatePicker templates={templates} selectedId={templateId} onSelect={setTemplateId} />
                    <DialogFooter>
                      <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                        {t("cancel")}
                      </Button>
                      <Button onClick={createPage} disabled={creating || !pageName.trim()}>
                        {t("createPage")}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              ) : null}
            </>
          }
        />
        <p className="max-w-[760px] text-sm text-muted-foreground">{description || tw("noDescription")}</p>

        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>{t("topLevelPages")}</h2>
          {topLevel.length ? (
            <div className="grid gap-3 sm:grid-cols-2">{topLevel.map(card)}</div>
          ) : (
            <EmptyState
              title={t("noPages")}
              action={
                canEdit ? (
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    {t("createPage")}
                  </Button>
                ) : undefined
              }
            />
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>{t("recentlyUpdated")}</h2>
          {recent.length ? <div className="grid gap-3 sm:grid-cols-2">{recent.map(card)}</div> : <EmptyState title={t("recentHint")} />}
        </section>
      </div>
    </div>
  );
}
