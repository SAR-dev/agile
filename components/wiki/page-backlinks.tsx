"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { SummaryList } from "@/components/disclosure/summary-list";

type Backlink = { id: string; title: string; spaceKey: string };

/** Pages that link here: the first three with their space key. The section header owns the title and count. */
export function PageBacklinks({ workspaceSlug, backlinks }: { workspaceSlug: string; backlinks: Backlink[] }) {
  if (backlinks.length === 0) return null;
  return (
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
  );
}
