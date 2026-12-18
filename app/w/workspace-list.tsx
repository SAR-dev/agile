"use client";

import { FolderKanban } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";

type PickerWorkspace = {
  id: string;
  slug: string;
  name: string;
  role: "owner" | "member";
  stats: { projects: number; members: number; activeSprints: number };
};

/** Show a search box once the list is longer than this. */
const SEARCH_THRESHOLD = 8;
/** Rows per group before "Show more". */
const GROUP_LIMIT = 8;

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function Row({ workspace, label }: { workspace: PickerWorkspace; label: string }) {
  const t = useTranslations("workspaces");
  return (
    <Link
      href={`/w/${workspace.slug}`}
      className="flex h-14 items-center gap-3 rounded-lg border border-border bg-card px-3 transition-colors hover:bg-accent"
    >
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
      >
        {initials(workspace.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{workspace.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-mono">{workspace.slug}</span>
          <span aria-hidden="true">·</span>
          <span>{t("projectCount", { count: workspace.stats.projects })}</span>
          <span aria-hidden="true">·</span>
          <span>{t("memberCount", { count: workspace.stats.members })}</span>
          {workspace.stats.activeSprints > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-primary-strong">{t("activeSprintCount", { count: workspace.stats.activeSprints })}</span>
            </>
          ) : null}
        </span>
      </span>
      <Lozenge tone="neutral">{label}</Lozenge>
      <FolderKanban className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

function Group({
  title,
  items,
  label,
  searching,
}: {
  title: string | null;
  items: readonly PickerWorkspace[];
  label: string;
  searching: boolean;
}) {
  const t = useTranslations("workspaces");
  const nav = useTranslations("nav");
  const [expanded, setExpanded] = React.useState(false);
  // While searching, show every match: hiding a hit behind "Show more" defeats the search.
  const shown = expanded || searching ? items : items.slice(0, GROUP_LIMIT);
  const hidden = items.length - shown.length;
  return (
    <section className="flex flex-col gap-2" aria-label={title ?? nav("workspaces")}>
      {title ? (
        <h2 className="text-[11px] font-semibold tracking-wide text-muted-foreground">
          {title.toUpperCase()} <span className="tabular-nums">· {items.length}</span>
        </h2>
      ) : null}
      <div className="flex flex-col gap-2">
        {shown.map((workspace) => (
          <Row key={workspace.id} workspace={workspace} label={label} />
        ))}
      </div>
      {hidden > 0 ? (
        <Button type="button" variant="secondary" size="sm" className="w-fit" onClick={() => setExpanded(true)}>
          {t("showMore", { count: hidden })}
        </Button>
      ) : null}
    </section>
  );
}

/**
 * Workspace picker body. Grouped by role (owners first), searchable once the list gets long, and capped per group
 * so a person in dozens of workspaces still lands on a short page.
 */
function WorkspaceList({ workspaces }: { workspaces: readonly PickerWorkspace[] }) {
  const t = useTranslations("workspaces");
  const te = useTranslations("enums");
  const [query, setQuery] = React.useState("");
  const needle = query.trim().toLowerCase();
  const matches = needle ? workspaces.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(needle)) : workspaces;

  const owned = matches.filter((item) => item.role === "owner");
  const member = matches.filter((item) => item.role !== "owner");

  return (
    <div className="flex flex-col gap-4">
      {workspaces.length > SEARCH_THRESHOLD ? (
        <Input
          type="search"
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}

      {matches.length === 0 ? (
        <EmptyState
          title={t("noMatch")}
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => setQuery("")}>
              {t("clearSearch")}
            </Button>
          }
        />
      ) : (
        <>
          {owned.length > 0 ? (
            <Group title={te("workspaceRole.owner")} items={owned} label={te("workspaceRole.owner")} searching={needle !== ""} />
          ) : null}
          {member.length > 0 ? (
            <Group title={te("workspaceRole.member")} items={member} label={te("workspaceRole.member")} searching={needle !== ""} />
          ) : null}
        </>
      )}
    </div>
  );
}

export { WorkspaceList };
