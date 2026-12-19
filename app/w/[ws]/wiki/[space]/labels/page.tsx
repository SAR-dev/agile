import { FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { lozengeVariants } from "@/components/ui/lozenge";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { cn } from "@/lib/utils";
import { listPagesByLabel, listSpaceLabels } from "@/lib/wiki/labels";
import { pageLabelSchema } from "@/lib/wiki/schemas";
import { getSpace } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; space: string }>;
  searchParams: Promise<{ label?: string | string[] }>;
};

export const instant = false;

/**
 * Label browse view: every label used in the space with its page count, and the
 * pages carrying the selected one. Both lists are filtered by the page ACL, so a
 * label that only exists on pages the viewer cannot read is not shown at all.
 */
export default async function SpaceLabelsPage({ params, searchParams }: Props) {
  const { ws, space: spaceParam } = await params;
  const { label: rawLabel } = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const space = await getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());
  const [nav, t, locale] = await Promise.all([getTranslations("nav"), getTranslations("wikiPage"), getLocale()]);

  // The query string is untrusted: anything that is not a valid label is treated as "no label selected".
  const parsed = pageLabelSchema.safeParse(typeof rawLabel === "string" ? rawLabel : "");
  const selected = parsed.success ? parsed.data : null;
  const [labels, pages] = await Promise.all([
    listSpaceLabels(ctx, workspace.id, space.key).catch(() => []),
    selected ? listPagesByLabel(ctx, workspace.id, space.key, selected).catch(() => []) : Promise.resolve([]),
  ]);
  const base = `/w/${ws}/wiki/${space.key}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, t("labels")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("labels")} meta={t("labelsHint", { space: space.name })} />

        {labels.length === 0 ? (
          <EmptyState title={t("noLabelsInSpace")} />
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label={t("labels")}>
            {labels.map((item) => {
              const active = item.label === selected;
              return (
                <li key={item.label}>
                  <Link
                    href={`${base}/labels?label=${encodeURIComponent(item.label)}`}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      lozengeVariants(),
                      "h-7 px-3 text-xs hover:bg-accent",
                      active && "bg-primary-subtle text-primary-strong hover:bg-primary-subtle",
                    )}
                  >
                    {item.label}
                    <span className="font-mono tabular-nums opacity-70">{item.count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {selected ? (
          <section aria-labelledby="labeled-pages" className="flex flex-col gap-2">
            <h2 id="labeled-pages" className="text-lg font-semibold">
              {t("pagesLabeled", { label: selected })}
            </h2>
            {pages.length === 0 ? (
              <EmptyState title={t("noPagesWithLabel")} />
            ) : (
              <ul className="flex flex-col gap-2">
                {pages.map((page) => (
                  <li key={page.id}>
                    <Link
                      href={`${base}/${page.id}`}
                      className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:bg-accent"
                    >
                      <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{page.title}</span>
                      <span className="text-xs text-muted-foreground">{formatDate(page.updatedAt, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : labels.length > 0 ? (
          <p className="text-sm text-muted-foreground">{t("chooseLabel")}</p>
        ) : null}
      </div>
    </>
  );
}
