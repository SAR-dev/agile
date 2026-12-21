"use client";

import { Trash2, TriangleAlert, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PersonLink } from "@/components/people/person-link";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type MemberRole = "owner" | "member";

export type Member = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: MemberRole;
  /** Wave 0 extension (project members): holds the lead role. */
  isLead?: boolean;
  /** Wave 0 extension (project members): the one primary lead shown in the UI. */
  isPrimaryLead?: boolean;
};

const SAMPLE_MEMBERS: readonly Member[] = [
  { id: "u-ana", name: "Ana Novak", email: "ana@acme.dev", role: "owner" },
  { id: "u-rafi", name: "Rafi Sayed", email: "rafi@acme.dev", role: "member" },
  { id: "u-kenji", name: "Kenji Tanaka", email: "kenji@acme.dev", role: "member" },
  { id: "u-mira", name: "Mira Patel", email: "mira@acme.dev", role: "member" },
];

/** Workspace members for Settings > Members. Rows are local state; role/remove changes delegate to the parent's server actions. */
export function MembersTable({
  members = SAMPLE_MEMBERS,
  onRoleChange,
  onRemove,
  footer,
  leadRolesToReview,
  onBulkAdd,
}: {
  members?: readonly Member[];
  onRoleChange?: (id: string, role: MemberRole) => unknown;
  onRemove?: (id: string) => unknown;
  /** Rendered inside the card under the rows, e.g. `Pagination`. */
  footer?: React.ReactNode;
  /** Wave 0 extension: extra lead-role holders for a lead to review (E1). */
  leadRolesToReview?: readonly { id: string; name: string }[];
  /** Wave 0 extension: bulk-add entry point (E9), rendered only when wired. */
  onBulkAdd?: () => void;
}) {
  const t = useTranslations("workspace");
  const tw = useTranslations("sharedUi.members");
  const e = useTranslations("enums");
  const [rows, setRows] = React.useState<readonly Member[]>(members);
  const roles: MemberRole[] = ["owner", "member"];
  const roleLabel = (role: MemberRole) => (role === "owner" ? e("workspaceRole.owner") : e("workspaceRole.member"));

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [removingMember, setRemovingMember] = React.useState<Member | null>(null);

  const changeRole = async (id: string, value: string) => {
    if (busyId) return;
    const role: MemberRole = value === "owner" ? "owner" : "member";
    setRows((current) => current.map((row) => (row.id === id ? { ...row, role } : row)));
    setBusyId(id);
    try {
      await onRoleChange?.(id, role);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await onRemove?.(id);
      setRows((current) => current.filter((row) => row.id !== id));
      setRemovingMember(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div data-slot="members-table" className="rounded-lg border border-border bg-card">
      {leadRolesToReview && leadRolesToReview.length > 0 ? (
        <div role="note" className="flex items-start gap-2 border-b border-border px-3 py-2.5">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-panel-note-fg" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{tw("leadsToReview")}</p>
            <p className="text-xs break-words text-muted-foreground">{tw("leadsToReviewBody")}</p>
            <ul className="mt-1 flex flex-wrap gap-1">
              {leadRolesToReview.map((person) => (
                <li key={person.id}>
                  <Lozenge>{person.name}</Lozenge>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {onBulkAdd ? (
        <div className="flex items-center justify-end border-b border-border px-3 py-2">
          <Button type="button" variant="secondary" size="sm" onClick={onBulkAdd}>
            <UserPlus className="size-4" /> {tw("bulkAdd")}
          </Button>
        </div>
      ) : null}
      <Table containerClassName="max-h-[640px] overflow-y-auto">
        <TableHeader sticky>
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("columnMember")}</TableHead>
            <TableHead>{t("columnRole")}</TableHead>
            <TableHead>
              <span className="sr-only">{t("actions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <span className="flex items-center gap-2 py-1">
                  <PersonLink id={member.id}>
                    <UserAvatar name={member.name} id={member.id} src={member.avatarUrl} />
                  </PersonLink>
                  <span className="flex min-w-0 flex-col">
                    <PersonLink id={member.id}>
                      <span className="truncate font-medium">{member.name}</span>
                    </PersonLink>
                    <span className="truncate text-xs text-muted-foreground">{member.email}</span>
                  </span>
                  {member.isPrimaryLead ? (
                    <Lozenge tone="done" className="shrink-0">
                      {tw("primaryLead")}
                    </Lozenge>
                  ) : member.isLead ? (
                    <Lozenge className="shrink-0">{tw("lead")}</Lozenge>
                  ) : null}
                </span>
              </TableCell>
              <TableCell className="w-32">
                <Select value={member.role} disabled={busyId === member.id} onValueChange={(value) => void changeRole(member.id, value)}>
                  <SelectTrigger id={`member-role-${member.id}`} aria-label={t("roleFor", { name: member.name })} className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((role) => (
                      <SelectItem key={role} value={role}>
                        {roleLabel(role)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell className="text-right">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busyId === member.id}
                  aria-busy={busyId === member.id || undefined}
                  aria-label={t("removeMember", { name: member.name })}
                  onClick={() => setRemovingMember(member)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {footer}

      <AlertDialog
        open={removingMember !== null}
        onOpenChange={(open) => {
          if (!open && busyId) return;
          if (!open) setRemovingMember(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeMemberTitle", { name: removingMember?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("removeMemberBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busyId !== null}
              aria-busy={busyId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (removingMember) void remove(removingMember.id);
              }}
            >
              {t("removeMember", { name: removingMember?.name ?? "" })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
