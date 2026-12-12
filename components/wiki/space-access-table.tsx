"use client";

import { Trash2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const ROLES = ["admin", "edit", "view"] as const;
export type AccessRole = (typeof ROLES)[number];

export type SpaceMember = { id: string; name: string; email?: string; role: AccessRole };

type SpaceAccessTableProps = {
  members: SpaceMember[];
  onChange?: (id: string, role: AccessRole) => void;
  onRemove?: (id: string) => void;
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
  const [roles, setRoles] = React.useState<Record<string, AccessRole>>(() => {
    const initial: Record<string, AccessRole> = {};
    for (const member of members) initial[member.id] = member.role;
    return initial;
  });

  const updateRole = (id: string, value: string) => {
    if (!isRole(value)) return;
    setRoles((current) => ({ ...current, [id]: value }));
    onChange?.(id, value);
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
                  <UserAvatar id={member.id} name={member.name} className="size-6" />
                  <span>
                    <span className="block font-medium">{member.name}</span>
                    {member.email ? <span className="block text-xs text-muted-foreground">{member.email}</span> : null}
                  </span>
                </span>
              </TableCell>
              <TableCell>
                <Select value={roles[member.id] ?? member.role} onValueChange={(value) => updateRole(member.id, value)}>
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
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("removeFromSpace", { name: member.name })}
                  onClick={() => onRemove?.(member.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
