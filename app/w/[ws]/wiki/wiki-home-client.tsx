"use client";

import { FileText, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { toggleStarAction } from "@/app/actions/projects";
import { PersonLink } from "@/components/people/person-link";
import { NavProgress } from "@/components/shell/nav-progress";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
  isOwner: boolean;
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";
const TABLE_WRAPPER = "rounded-lg border border-border bg-card";
const ROW_LINK = "font-medium hover:underline";

export function WikiHomeClient({ workspaceSlug, workspaceId, spaces, pages, drafts, starredPages, isOwner }: WikiHomeClientProps) {
  const t = useTranslations("wikiHome");
  const tw = useTranslations("wiki");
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

  const starredSpaces = spaces.filter((space) => stars.has(space.id));
  const recentPages = [...pages].sort((a, b) => b.updated.localeCompare(a.updated));

  return (
    <>
      <PageHeader
        title={nav("wiki")}
        meta={t("spaceCount", { count: spaces.length })}
        actions={<WikiHomeActions workspaceSlug={workspaceSlug} workspaceId={workspaceId} spaces={spaces} isOwner={isOwner} />}
      />
      <PageBody>
        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>{t("spaces")}</h2>
          {spaces.length ? (
            <div className={TABLE_WRAPPER}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <span className="sr-only">{t("starred")}</span>
                    </TableHead>
                    <TableHead>{t("nameColumn")}</TableHead>
                    <TableHead className="w-24">{t("keyColumn")}</TableHead>
                    <TableHead className="hidden md:table-cell">{t("descriptionColumn")}</TableHead>
                    <TableHead className="w-20">{t("pagesColumn")}</TableHead>
                    <TableHead className="w-28">{t("updatedColumn")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {spaces.map((space) => {
                    const href = `/w/${workspaceSlug}/wiki/${space.key}`;
                    const isStarred = stars.has(space.id);
                    return (
                      <TableRow key={space.id}>
                        <TableCell>
                          <button
                            type="button"
                            disabled={pending}
                            aria-busy={pending || undefined}
                            aria-label={isStarred ? t("unstar", { name: space.name }) : t("star", { name: space.name })}
                            aria-pressed={isStarred}
                            onClick={() => void toggleStar(space)}
                            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <Star className={cn("size-4", isStarred && "fill-current text-primary")} />
                          </button>
                        </TableCell>
                        <TableCell>
                          <Link href={href} className={cn(ROW_LINK, "flex items-center gap-2")}>
                            <NavProgress />
                            <span
                              aria-hidden="true"
                              className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-subtle font-mono text-[10px] font-semibold uppercase text-primary-strong"
                            >
                              {space.key.slice(0, 2)}
                            </span>
                            {space.name}
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{space.key}</TableCell>
                        <TableCell className="hidden max-w-[360px] truncate text-muted-foreground md:table-cell">
                          {space.description || tw("noDescription")}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{space.pageCount}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{space.updated}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState title={t("noSpaces")} />
          )}
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="flex min-w-0 flex-col gap-2">
            <h2 className={SECTION_TITLE}>{t("starred")}</h2>
            {starredSpaces.length || starredPages.length ? (
              <div className={TABLE_WRAPPER}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("nameColumn")}</TableHead>
                      <TableHead className="w-24">{t("typeColumn")}</TableHead>
                      <TableHead className="w-24">{t("spaceColumn")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {starredSpaces.map((space) => (
                      <TableRow key={space.id}>
                        <TableCell>
                          <Link href={`/w/${workspaceSlug}/wiki/${space.key}`} className={cn(ROW_LINK, "flex items-center gap-2")}>
                            <NavProgress />
                            <Star className="size-4 shrink-0 text-primary" />
                            {space.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t("typeSpace")}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{space.key}</TableCell>
                      </TableRow>
                    ))}
                    {starredPages.map((page) => (
                      <TableRow key={page.id}>
                        <TableCell className="max-w-[260px]">
                          <Link
                            href={`/w/${workspaceSlug}/wiki/${page.spaceKey}/${page.id}`}
                            className={cn(ROW_LINK, "flex items-center gap-2")}
                          >
                            <NavProgress />
                            <FileText className="size-4 shrink-0 text-muted-foreground" />
                            <span className="truncate">{page.title}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t("typePage")}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{page.spaceKey}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState title={t("starHint")} />
            )}
          </section>
          <section className="flex min-w-0 flex-col gap-2">
            <h2 className={SECTION_TITLE}>{t("myDrafts")}</h2>
            {drafts.length ? (
              <div className={TABLE_WRAPPER}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("titleColumn")}</TableHead>
                      <TableHead className="w-24">{t("spaceColumn")}</TableHead>
                      <TableHead className="w-28">{t("updatedColumn")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {drafts.map((draft) => (
                      <TableRow key={draft.pageId}>
                        <TableCell className="max-w-[260px]">
                          <Link
                            href={`/w/${workspaceSlug}/wiki/${draft.spaceKey}/${draft.pageId}/edit`}
                            className={cn(ROW_LINK, "flex items-center gap-2")}
                          >
                            <NavProgress />
                            <FileText className="size-4 shrink-0 text-muted-foreground" />
                            <span className="truncate">{draft.title}</span>
                            <Lozenge>{tw("draft")}</Lozenge>
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{draft.spaceKey}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{draft.updated}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState title={t("draftsHint")} />
            )}
          </section>
        </div>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className={SECTION_TITLE}>{t("recentlyUpdated")}</h2>
            <Link href={`/w/${workspaceSlug}/wiki/pages`} className="text-xs text-primary hover:underline">
              {t("seeAll")}
            </Link>
          </div>
          {recentPages.length ? (
            <div className={TABLE_WRAPPER}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("titleColumn")}</TableHead>
                    <TableHead className="hidden md:table-cell">{t("excerptColumn")}</TableHead>
                    <TableHead className="w-24">{t("spaceColumn")}</TableHead>
                    <TableHead className="w-40">{t("authorColumn")}</TableHead>
                    <TableHead className="w-28">{t("updatedColumn")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentPages.map((page) => (
                    <TableRow key={page.id}>
                      <TableCell className="max-w-[280px]">
                        <Link
                          href={`/w/${workspaceSlug}/wiki/${page.spaceKey}/${page.id}`}
                          className={cn(ROW_LINK, "flex items-center gap-2")}
                        >
                          <NavProgress />
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{page.title}</span>
                        </Link>
                      </TableCell>
                      <TableCell className="hidden max-w-[320px] truncate text-muted-foreground md:table-cell">
                        {page.excerpt || tw("noContent")}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{page.spaceKey}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <PersonLink id={page.authorId} className="inline-flex min-w-0 items-center gap-2">
                            <UserAvatar id={page.authorId} name={page.author} src={page.authorAvatarUrl} className="size-5" />
                            <span className="truncate">{page.author}</span>
                          </PersonLink>
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{page.updated}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState title={t("recentHint")} />
          )}
        </section>
      </PageBody>
    </>
  );
}
