"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createPageAction, toggleSpaceWatchAction } from "@/app/actions/wiki-pages";
import { PageHeader } from "@/components/shell/page-header";
import { WatchButton } from "@/components/tickets/watch-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageCard } from "@/components/wiki/page-card";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";

export type OverviewPage = {
  id: string;
  title: string;
  parentId?: string;
  archived: boolean;
  excerpt: string;
  author: string;
  authorId: string;
  authorAvatarUrl?: string | null;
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
  const terr = useTranslations("errors");
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pageName, setPageName] = React.useState("");
  const [templateId, setTemplateId] = React.useState("blank");
  const [creating, setCreating] = React.useState(false);
  const [watching, setWatching] = React.useState(initialWatching);
  const [watchCount, setWatchCount] = React.useState(initialWatchCount);
  const [watchBusy, setWatchBusy] = React.useState(false);
  const [titleError, setTitleError] = React.useState<string | null>(null);
  const pageNameRef = React.useRef<HTMLInputElement>(null);

  const visible = pages.filter((page) => !page.archived);
  // One list, newest first: the page tree in the sidebar already shows the hierarchy, so a second
  // "top-level pages" list only repeated the same cards.
  const recent = [...visible].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);

  const createPage = async () => {
    if (creating) return;
    const title = pageName.trim();
    if (!title) {
      setTitleError(t("nameRequired"));
      setTimeout(() => pageNameRef.current?.focus(), 0);
      return;
    }
    setCreating(true);
    try {
      const result = await createPageAction({ workspaceId, spaceKey, title, parentId: null });
      if (!result.ok) {
        setCreating(false);
        const fieldError = result.error.fields?.title;
        if (fieldError) {
          setTitleError(fieldError);
          setTimeout(() => pageNameRef.current?.focus(), 0);
        } else {
          toast.error(result.error.message);
        }
        return;
      }
      setTitleError(null);
      setCreateOpen(false);
      setPageName("");
      toast.success(t("pageCreated"));
      router.push(`${base}/${result.data.id}/edit${templateId === "blank" ? "" : `?template=${templateId}`}`);
    } catch {
      setCreating(false);
      toast.error(terr("unexpected"));
    }
  };

  const card = (page: OverviewPage) => (
    <PageCard
      key={page.id}
      title={page.title}
      excerpt={page.excerpt}
      author={page.author}
      authorId={page.authorId}
      authorAvatarUrl={page.authorAvatarUrl}
      updatedAt={page.updated}
      href={`${base}/${page.id}`}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-[984px] p-5">
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <PageHeader
          title={spaceName}
          meta={t("meta", { key: spaceKey, count: visible.length })}
          actions={
            <>
              <WatchButton
                target="space"
                size="default"
                watching={watching}
                count={watchCount}
                disabled={watchBusy}
                onToggle={() => {
                  if (watchBusy) return;
                  const next = !watching;
                  setWatchBusy(true);
                  setWatching(next);
                  void toggleSpaceWatchAction({ workspaceId, spaceKey })
                    .then((result) => {
                      if (!result.ok) {
                        setWatching(!next);
                        toast.error(result.error.message);
                        return;
                      }
                      setWatching(result.data.watching);
                      setWatchCount(result.data.count);
                      toast.success(result.data.watching ? t("watchingSpace") : t("stoppedWatchingSpace"));
                    })
                    .catch(() => {
                      setWatching(!next);
                      toast.error(terr("unexpected"));
                    })
                    .finally(() => setWatchBusy(false));
                }}
              />
              <Button asChild variant="secondary">
                <Link href={`${base}/labels`}>{t("labels")}</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href={`${base}/pages`}>{t("allPages")}</Link>
              </Button>
              {canManage ? (
                <>
                  <Button asChild variant="secondary">
                    <Link href={`${base}/review`}>{t("reviewQueue")}</Link>
                  </Button>
                  <Button asChild variant="secondary">
                    <Link href={`${base}/settings`}>{t("spaceSettings")}</Link>
                  </Button>
                </>
              ) : null}
              {canEdit ? (
                <Dialog
                  open={createOpen}
                  onOpenChange={(open) => {
                    if (!open && creating) return;
                    setCreateOpen(open);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button>{t("createPage")}</Button>
                  </DialogTrigger>
                  <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void createPage();
                      }}
                      className="flex min-w-0 flex-col gap-4"
                    >
                      <DialogHeader>
                        <DialogTitle>{t("createPageTitle")}</DialogTitle>
                        <DialogDescription>{t("createPageDescription")}</DialogDescription>
                      </DialogHeader>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="page-name">{t("name")}</Label>
                        <Input
                          id="page-name"
                          ref={pageNameRef}
                          placeholder={t("pageNamePlaceholder")}
                          value={pageName}
                          aria-invalid={titleError ? true : undefined}
                          aria-describedby={titleError ? "page-name-error" : undefined}
                          onChange={(event) => {
                            setPageName(event.target.value);
                            setTitleError(null);
                          }}
                        />
                        <p id="page-name-error" role={titleError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                          {titleError ?? ""}
                        </p>
                      </div>
                      <TemplatePicker templates={templates} selectedId={templateId} onSelect={setTemplateId} />
                      <DialogFooter>
                        <Button type="button" variant="secondary" disabled={creating} onClick={() => setCreateOpen(false)}>
                          {t("cancel")}
                        </Button>
                        <Button type="submit" disabled={creating} aria-busy={creating || undefined}>
                          {t("createPage")}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              ) : null}
            </>
          }
        />
        <p className="max-w-[760px] text-sm text-muted-foreground">{description || tw("noDescription")}</p>

        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>{t("recentlyUpdated")}</h2>
          {recent.length ? (
            <div className="grid gap-3 sm:grid-cols-2">{recent.map(card)}</div>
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
      </div>
    </div>
  );
}
