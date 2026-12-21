"use client";

import { Trash2, UserPlus } from "lucide-react";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const ROLES = ["admin", "edit", "view"] as const;
export type AccessRole = (typeof ROLES)[number];

export type SpaceMember = { id: string; name: string; email?: string; avatarUrl?: string | null; role: AccessRole };

type SpaceAccessTableProps = {
  members: SpaceMember[];
  /** Return false when the save failed so the optimistic role rolls back. */
  // biome-ignore lint/suspicious/noConfusingVoidType: callers may be sync (void) or async (Promise<boolean>)
  onChange?: (id: string, role: AccessRole) => void | Promise<boolean>;
  // biome-ignore lint/suspicious/noConfusingVoidType: callers may be sync (void) or async (Promise<boolean>)
  onRemove?: (id: string) => void | Promise<boolean>;
  onInvite?: () => void;
  className?: string;
  /** Small label above the table. Pass null when the page already has a heading for this section. */
  title?: string | null;
};

function isRole(value: string): value is AccessRole {
  return ROLES.includes(value as AccessRole);
}

export function SpaceAccessTable({ members, onChange, onRemove, onInvite, className, title }: SpaceAccessTableProps) {
  const t = useTranslations("wiki");
  const tc = useTranslations("common");
  const [roles, setRoles] = React.useState<Record<string, AccessRole>>(() => {
    const initial: Record<string, AccessRole> = {};
    for (const member of members) initial[member.id] = member.role;
    return initial;
  });
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  // Resync from server props after a refresh (e.g. a failed save reverts).
  React.useEffect(() => {
    setRoles(() => {
      const next: Record<string, AccessRole> = {};
      for (const member of members) next[member.id] = member.role;
      return next;
    });
  }, [members]);

  const updateRole = async (id: string, value: string) => {
    if (!isRole(value) || pendingId) return;
    const previous = roles[id];
    setRoles((current) => ({ ...current, [id]: value }));
    setPendingId(id);
    try {
      const ok = (await onChange?.(id, value)) ?? true;
      if (!ok) {
        setRoles((current) => (previous ? { ...current, [id]: previous } : current));
      }
    } catch {
      // A thrown failure rolls back just like a returned one; the caller
      // toasts the error.
      setRoles((current) => (previous ? { ...current, [id]: previous } : current));
    } finally {
      setPendingId(null);
    }
  };

  const removeMember = async (id: string) => {
    if (pendingId) return;
    setPendingId(id);
    try {
      await onRemove?.(id);
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div data-slot="space-access-table" className={cn("flex flex-col gap-2", className)}>
      <div className={cn("flex items-center gap-2", title ? "justify-between" : "justify-end")}>
        {title !== null ? (
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title ?? t("spaceAccess")}</p>
        ) : null}
        {onInvite ? (
          <Button type="button" size="sm" variant="secondary" onClick={onInvite}>
            <UserPlus className="size-4" /> {t("invite")}
          </Button>
        ) : null}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("memberColumn")}</TableHead>
            <TableHead>{t("accessColumn")}</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">{t("actionsColumn")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <span className="flex items-center gap-2">
                  <PersonLink id={member.id} className="inline-flex min-w-0 items-center gap-2">
                    <UserAvatar id={member.id} name={member.name} src={member.avatarUrl} className="size-6" />
                    <span>
                      <span className="block font-medium">{member.name}</span>
                      {member.email ? <span className="block text-xs text-muted-foreground">{member.email}</span> : null}
                    </span>
                  </PersonLink>
                </span>
              </TableCell>
              <TableCell>
                <Select
                  value={roles[member.id] ?? member.role}
                  disabled={pendingId === member.id}
                  onValueChange={(value) => void updateRole(member.id, value)}
                >
                  <SelectTrigger aria-label={t("accessFor", { name: member.name })} className="h-7 w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">{t("spaceRoleAdmin")}</SelectItem>
                    <SelectItem value="edit">{t("spaceRoleEdit")}</SelectItem>
                    <SelectItem value="view">{t("spaceRoleView")}</SelectItem>
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={pendingId === member.id}
                      aria-busy={pendingId === member.id || undefined}
                      aria-label={t("removeFromSpace", { name: member.name })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t("removeMemberTitle", { name: member.name })}</AlertDialogTitle>
                      <AlertDialogDescription>{t("removeMemberBody")}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={pendingId === member.id}>{tc("cancel")}</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        disabled={pendingId === member.id}
                        onClick={(event) => {
                          event.preventDefault();
                          void removeMember(member.id);
                        }}
                      >
                        {t("removeFromSpace", { name: member.name })}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
