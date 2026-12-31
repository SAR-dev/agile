"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { avatarTint } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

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

function Row({ workspace }: { workspace: PickerWorkspace }) {
  const t = useTranslations("workspaces");
  const { projects, members, activeSprints } = workspace.stats;
  return (
    <li>
      <Link
        href={`/w/${workspace.slug}`}
        className="group flex min-h-16 items-center gap-3 px-3 py-2 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span
          aria-hidden="true"
          className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold", avatarTint(workspace.id))}
        >
          {initials(workspace.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-base font-semibold">{workspace.name}</span>
            {activeSprints > 0 ? <Lozenge tone="progress">{t("activeSprintCount", { count: activeSprints })}</Lozenge> : null}
          </span>
          <span className="block truncate font-mono text-xs text-muted-foreground">{workspace.slug}</span>
          <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums sm:hidden">
            <span>{t("projectCount", { count: projects })}</span>
            <span>{t("memberCount", { count: members })}</span>
          </span>
        </span>
        <span className="hidden shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:flex">
          <span className="w-24">{t("projectCount", { count: projects })}</span>
          <span className="w-24">{t("memberCount", { count: members })}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function Group({ title, items, searching }: { title: string; items: readonly PickerWorkspace[]; searching: boolean }) {
  const t = useTranslations("workspaces");
  const [expanded, setExpanded] = React.useState(false);
  // While searching, show every match: hiding a hit behind "Show more" defeats the search.
  const shown = expanded || searching ? items : items.slice(0, GROUP_LIMIT);
  const hidden = items.length - shown.length;
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        <Lozenge tone="neutral" className="tabular-nums">
          {items.length}
        </Lozenge>
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {shown.map((workspace) => (
          <Row key={workspace.id} workspace={workspace} />
        ))}
      </ul>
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
    <div className="flex flex-col gap-5">
      {workspaces.length > SEARCH_THRESHOLD ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            className="pl-8"
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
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
          {owned.length > 0 ? <Group title={te("workspaceRole.owner")} items={owned} searching={needle !== ""} /> : null}
          {member.length > 0 ? <Group title={te("workspaceRole.member")} items={member} searching={needle !== ""} /> : null}
        </>
      )}
    </div>
  );
}

export { WorkspaceList };
