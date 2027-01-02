"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { changeMemberRoleAction, removeMemberAction } from "@/app/actions/workspaces";
import { PersonLink } from "@/components/people/person-link";
import { type Member, type MemberRole, MembersTable } from "@/components/settings/members-table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Filter = "all" | "owner" | "member";

const PAGE_SIZE = 25;

function matches(member: { name: string; email: string }, query: string) {
  return `${member.name} ${member.email}`.toLowerCase().includes(query.trim().toLowerCase());
}

/** Owner-only members view: search, role filter, paging, guarded role changes and removals. */
export function MembersClient({
  members,
  lastOwnerId,
  invitesHref,
  slug,
}: {
  members: readonly Member[];
  lastOwnerId: string | null;
  invitesHref: string;
  slug: string;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [rows, setRows] = React.useState<readonly Member[]>(members);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [resetKey, setResetKey] = React.useState(0);
  const filters: readonly { id: Filter; label: string }[] = [
    { id: "all", label: t("filterAll") },
    { id: "owner", label: t("filterOwners") },
    { id: "member", label: t("filterMembers") },
  ];
  const roleLabel = (role: MemberRole) => (role === "owner" ? e("workspaceRole.owner") : e("workspaceRole.member"));

  const visible = React.useMemo(
    () => rows.filter((member) => matches(member, query) && (filter === "all" || member.role === filter)),
    [rows, query, filter],
  );
  const paging = usePagination(visible, PAGE_SIZE);

  // MembersTable owns its rows locally. A guarded action remounts it so the rejected change is discarded.
  const reject = () => setResetKey((key) => key + 1);

  const onRoleChange = async (id: string, role: MemberRole) => {
    if (id === lastOwnerId && role !== "owner") {
      toast.error(t("lastOwnerDemote"));
      reject();
      return;
    }
    const result = await changeMemberRoleAction({ slug, userId: id, role });
    if (!result.ok) {
      toast.error(result.error.message);
      reject();
      return;
    }
    setRows((current) => current.map((row) => (row.id === id ? { ...row, role } : row)));
    toast.success(t("roleChanged", { role: roleLabel(result.data.role) }));
  };

  const onRemove = async (id: string) => {
    if (id === lastOwnerId) {
      toast.error(t("lastOwnerRemove"));
      reject();
      return;
    }
    const result = await removeMemberAction({ slug, userId: id });
    if (!result.ok) {
      toast.error(result.error.message);
      reject();
      return;
    }
    setRows((current) => current.filter((row) => row.id !== id));
    toast.success(t("memberRemoved"));
  };

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-64"
          placeholder={t("searchByNameOrEmail")}
          aria-label={t("searchMembers")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            paging.setPage(0);
          }}
        />
        <fieldset className="flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5">
          <legend className="sr-only">{t("filterByRole")}</legend>
          {filters.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={filter === item.id}
              className={cn("h-6.5 rounded-full px-2.5 text-xs", filter === item.id && "bg-primary-subtle text-primary-strong")}
              onClick={() => {
                setFilter(item.id);
                paging.setPage(0);
              }}
            >
              {item.label}
            </Button>
          ))}
        </fieldset>
        <Button asChild variant="secondary" className="ml-auto">
          <Link href={invitesHref}>{t("invitePeople")}</Link>
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={t("noMembersMatchFilters")}
          action={
            <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
              {t("clearFilters")}
            </Button>
          }
        />
      ) : (
        <MembersTable
          key={`${resetKey}-${paging.page}-${filter}-${query}-${rows.length}`}
          members={paging.pageItems}
          onRoleChange={onRoleChange}
          onRemove={onRemove}
          footer={<Pagination {...paging} label={t("membersLabel")} onPageChange={paging.setPage} />}
        />
      )}
    </div>
  );
}

export type ReadOnlyMember = { id: string; name: string; email: string; role: MemberRole; joined: string };

/** Member view for non-owners: the same search and paging, no role or removal controls. */
export function ReadOnlyMembers({ members }: { members: readonly ReadOnlyMember[] }) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [query, setQuery] = React.useState("");
  const visible = React.useMemo(() => members.filter((member) => matches(member, query)), [members, query]);
  const paging = usePagination(visible, PAGE_SIZE);

  return (
    <div className="flex flex-col gap-3">
      <Input
        className="max-w-64"
        placeholder={t("searchByNameOrEmail")}
        aria-label={t("searchMembers")}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          paging.setPage(0);
        }}
      />
      {visible.length === 0 ? (
        <EmptyState title={t("noMembersMatchSearch")} />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table containerClassName="max-h-[640px] overflow-y-auto">
            <TableHeader sticky>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("columnMember")}</TableHead>
                <TableHead>{t("columnRole")}</TableHead>
                <TableHead>{t("columnJoined")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paging.pageItems.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <span className="flex flex-col py-1">
                      <PersonLink id={member.id}>
                        <span className="font-medium">{member.name}</span>
                      </PersonLink>
                      <span className="text-xs text-muted-foreground">{member.email}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {member.role === "owner" ? e("workspaceRole.owner") : e("workspaceRole.member")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{member.joined}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination {...paging} label={t("membersLabel")} onPageChange={paging.setPage} />
        </div>
      )}
    </div>
  );
}
