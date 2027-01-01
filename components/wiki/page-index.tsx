import { Archive, ChevronLeft, ChevronRight, FileText, Lock, Search } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format/date";
import type { PageIndexResult, PageIndexSort } from "@/lib/wiki/page-index";

type PageIndexProps = {
  title: string;
  hint: string;
  workspaceSlug: string;
  /** Path of the index route, e.g. `/w/demo/wiki/ENG/pages`. */
  base: string;
  result: PageIndexResult;
  locale: string;
  /** Show each row's space key (the workspace-wide directory). */
  showSpace?: boolean;
};

/**
 * Shared all-pages directory: search, sort links and a pager, all in the URL
 * (one server query per view). Used by the space index and the wiki-wide one.
 */
export async function PageIndex({ title, hint, workspaceSlug, base, result, locale, showSpace = false }: PageIndexProps) {
  const t = await getTranslations("wikiPage");
  const href = (changes: { q?: string; sort?: PageIndexSort; page?: number }) => {
    const params = new URLSearchParams();
    const q = changes.q ?? result.q;
    if (q) params.set("q", q);
    const sort = changes.sort ?? result.sort;
    if (sort !== "updated") params.set("sort", sort);
    const page = changes.page ?? 1;
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    return query ? `${base}?${query}` : base;
  };
  const sortOptions: { sort: PageIndexSort; label: string }[] = [
    { sort: "updated", label: t("sortUpdated") },
    { sort: "title", label: t("sortTitle") },
    { sort: "tree", label: t("sortTree") },
  ];

  return (
    <>
      <PageHeader title={title} meta={hint} />
      <PageBody>
        <div className="flex flex-wrap items-center gap-2">
          <form action={base} className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="q"
                defaultValue={result.q}
                placeholder={t("searchPages")}
                aria-label={t("searchPages")}
                className="h-8 w-full pl-7 sm:w-64"
              />
            </div>
            {result.sort !== "updated" ? <input type="hidden" name="sort" value={result.sort} /> : null}
            <Button type="submit" variant="secondary" size="sm">
              {t("search")}
            </Button>
          </form>
          <div className="ml-auto flex items-center gap-1">
            {sortOptions.map((option) => (
              <Link
                key={option.sort}
                href={href({ sort: option.sort, page: 1 })}
                aria-current={result.sort === option.sort ? "true" : undefined}
                className={
                  result.sort === option.sort
                    ? "rounded-full bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary-strong"
                    : "rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                }
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>

        {result.truncated ? (
          <p role="status" className="rounded-md bg-muted px-3 py-1.5 text-xs text-muted-foreground">
            {t("indexTruncated", { max: 1000 })}
          </p>
        ) : null}

        {result.rows.length === 0 ? (
          <p className="rounded-lg border border-border bg-card px-3 py-6 text-center text-sm text-muted-foreground">
            {result.q ? t("noPagesFound", { query: result.q }) : t("noPages")}
          </p>
        ) : (
          <ul className="flex flex-col rounded-lg border border-border bg-card">
            {result.rows.map((row) => (
              <li key={row.id} className="border-b border-border last:border-b-0">
                <Link
                  href={`/w/${workspaceSlug}/wiki/${row.spaceKey}/${row.id}`}
                  className="flex h-9 items-center gap-2 px-3 text-sm hover:bg-accent"
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{row.title}</span>
                  {row.restricted ? <Lock aria-label={t("pageLinkRestricted")} className="size-3 shrink-0 text-muted-foreground" /> : null}
                  {row.archived ? (
                    <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      <Archive className="size-3" /> {t("archivedTitle")}
                    </span>
                  ) : null}
                  {showSpace ? <span className="font-mono text-xs text-muted-foreground">{row.spaceKey}</span> : null}
                  <span className="w-28 text-right text-xs text-muted-foreground">{formatDate(row.updatedAt, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {result.pageCount > 1 ? (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{t("pageOf", { page: result.page, pages: result.pageCount })}</span>
            <div className="flex items-center gap-2">
              {result.page > 1 ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={href({ page: result.page - 1 })}>
                    <ChevronLeft className="size-4" /> {t("previousPage")}
                  </Link>
                </Button>
              ) : null}
              {result.page < result.pageCount ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={href({ page: result.page + 1 })}>
                    {t("nextPage")} <ChevronRight className="size-4" />
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </PageBody>
    </>
  );
}
