"use client";

import { Trash2 } from "lucide-react";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type MemberRole = "owner" | "member";

export type Member = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
};

const SAMPLE_MEMBERS: readonly Member[] = [
  { id: "u-ana", name: "Ana Novak", email: "ana@acme.dev", role: "owner" },
  { id: "u-rafi", name: "Rafi Sayed", email: "rafi@acme.dev", role: "member" },
  { id: "u-kenji", name: "Kenji Tanaka", email: "kenji@acme.dev", role: "member" },
  { id: "u-mira", name: "Mira Patel", email: "mira@acme.dev", role: "member" },
];

const ROLE_LABELS: Record<MemberRole, string> = { owner: "Owner", member: "Member" };

/** Workspace members for Settings > Members. Local state keeps the prototype interactive. */
export function MembersTable({
  members = SAMPLE_MEMBERS,
  onRoleChange,
  onRemove,
  footer,
}: {
  members?: readonly Member[];
  onRoleChange?: (id: string, role: MemberRole) => void;
  onRemove?: (id: string) => void;
  /** Rendered inside the card under the rows, e.g. `Pagination`. */
  footer?: React.ReactNode;
}) {
  const [rows, setRows] = React.useState<readonly Member[]>(members);

  const changeRole = (id: string, value: string) => {
    const role: MemberRole = value === "owner" ? "owner" : "member";
    setRows((current) => current.map((row) => (row.id === id ? { ...row, role } : row)));
    onRoleChange?.(id, role);
  };

  const remove = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
    onRemove?.(id);
  };

  return (
    <div data-slot="members-table" className="rounded-lg border border-border bg-card">
      <Table containerClassName="max-h-[640px] overflow-y-auto">
        <TableHeader sticky>
          <TableRow className="hover:bg-transparent">
            <TableHead>MEMBER</TableHead>
            <TableHead>ROLE</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <span className="flex items-center gap-2 py-1">
                  <UserAvatar name={member.name} id={member.id} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{member.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{member.email}</span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="w-32">
                <Select value={member.role} onValueChange={(value) => changeRole(member.id, value)}>
                  <SelectTrigger id={`member-role-${member.id}`} aria-label={`Role for ${member.name}`} className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ROLE_LABELS) as MemberRole[]).map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell className="text-right">
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${member.name}`} onClick={() => remove(member.id)}>
                  <Trash2 className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {footer}
    </div>
  );
}
