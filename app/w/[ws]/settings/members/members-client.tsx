"use client";

import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { changeMemberRoleAction, removeMemberAction } from "@/app/actions/workspaces";
import { type Member, type MemberRole, MembersTable } from "@/components/settings/members-table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Filter = "all" | "owner" | "member";

const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "owner", label: "Owners" },
  { id: "member", label: "Members" },
];

/** Owner-only members view: search, role filter, guarded role changes and removals. */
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
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [resetKey, setResetKey] = React.useState(0);

  const visible = members.filter((member) => {
    const matchesQuery = `${member.name} ${member.email}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (filter === "all" || member.role === filter);
  });

  // MembersTable owns its rows locally. A guarded action remounts it so the rejected change is discarded.
  const reject = () => setResetKey((key) => key + 1);

  const onRoleChange = async (id: string, role: MemberRole) => {
    if (id === lastOwnerId && role !== "owner") {
      toast.error("The last owner cannot be demoted.");
      reject();
      return;
    }
    const result = await changeMemberRoleAction({ slug, userId: id, role });
    if (!result.ok) {
      toast.error(result.error.message);
      reject();
      return;
    }
    toast.success(`Role changed to ${result.data.role}`);
  };

  const onRemove = async (id: string) => {
    if (id === lastOwnerId) {
      toast.error("The last owner cannot be removed.");
      reject();
      return;
    }
    const result = await removeMemberAction({ slug, userId: id });
    if (!result.ok) {
      toast.error(result.error.message);
      reject();
      return;
    }
    toast.success("Member removed");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-64"
          placeholder="Search by name or email"
          aria-label="Search members"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <fieldset className="flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5">
          <legend className="sr-only">Filter by role</legend>
          {FILTERS.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={filter === item.id}
              className={cn("h-7 rounded-full px-2.5 text-xs", filter === item.id && "bg-primary-subtle text-primary-strong")}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </fieldset>
        <Button asChild variant="secondary" className="ml-auto">
          <Link href={invitesHref}>Invite people</Link>
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No members match these filters."
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <MembersTable key={`${resetKey}-${filter}-${query}`} members={visible} onRoleChange={onRoleChange} onRemove={onRemove} />
      )}
    </div>
  );
}
