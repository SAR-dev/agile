"use client";

import { FileText, Link2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SummaryList } from "@/components/disclosure/summary-list";
import { PageMetaRow } from "@/components/wiki/page-meta-row";

type Backlink = { id: string; title: string; spaceKey: string };

/** Pages that link here: a count and the first three. Hidden while there are none. */
export function PageBacklinks({ workspaceSlug, backlinks }: { workspaceSlug: string; backlinks: Backlink[] }) {
  const t = useTranslations("wikiPage");
  if (backlinks.length === 0) return null;
  return (
    <PageMetaRow id="page-linked-from" icon={Link2} title={t("linkedFrom")} count={backlinks.length}>
      <SummaryList
        items={backlinks}
        getKey={(backlink) => backlink.id}
        listClassName="gap-1.5"
        renderItem={(backlink) => (
          <Link
            href={`/w/${workspaceSlug}/wiki/${backlink.spaceKey}/${backlink.id}`}
            className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:bg-accent pointer-coarse:min-h-11"
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{backlink.title}</span>
            <span className="text-xs text-muted-foreground">{backlink.spaceKey}</span>
          </Link>
        )}
      />
    </PageMetaRow>
  );
}
