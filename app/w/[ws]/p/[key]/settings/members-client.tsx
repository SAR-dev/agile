"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { setProjectMemberAction } from "@/app/actions/projects";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProjectRole } from "@/lib/permissions/can";
import type { ProjectMemberView } from "@/lib/projects/members";

const NONE = "__none__";

type Person = { id: string; name: string; email: string; role: "owner" | "member" };

export type MemberChangeRow = {
  id: string;
  targetName: string;
  actorName: string;
  fromRole: ProjectRole | null;
  toRole: ProjectRole | null;
  date: string;
};

/**
 * Per-project membership (Phase 11): while nobody is listed the project is
 * open to every workspace member; the first row restricts it to listed users.
 */
export function ProjectMembersClient({
  workspaceId,
  projectKey,
  people,
  initial,
  primaryLeadId,
  canManage,
  changes = [],
}: {
  workspaceId: string;
  projectKey: string;
  people: Person[];
  initial: ProjectMemberView[];
  /** The project's primary lead (`projects.lead_id`), marked when listed (E1). */
  primaryLeadId?: string | null;
  canManage: boolean;
  /** Recent role-change audit rows (E3); empty for viewers who cannot manage members. */
  changes?: MemberChangeRow[];
}) {
  const t = useTranslations("projectSettings");
  const tw = useTranslations("wave0.members");
  const [rows, setRows] = React.useState(new Map(initial.map((row) => [row.userId, row.role])));
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(new Map(initial.map((row) => [row.userId, row.role]))), [initial]);

  const setRole = (userId: string, value: string) => {
    const role = value === NONE ? null : (value as ProjectRole);
    setBusy(true);
    void setProjectMemberAction({ workspaceId, projectKey, userId, role }).then((result) => {
      setBusy(false);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => {
        const next = new Map(prev);
        if (role) next.set(userId, role);
        else next.delete(userId);
        return next;
      });
      toast.success(t("memberSaved"));
    });
  };

  const roleLabel = (role: ProjectRole | null) =>
    role === null
      ? t("memberNotListed")
      : role === "viewer"
        ? t("memberRoleViewer")
        : role === "lead"
          ? t("memberRoleLead")
          : t("memberRoleMember");

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("membersTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("membersHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {people.map((person) => (
          <div key={person.id} className="flex items-center gap-2 px-3 py-2">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="min-w-0 truncate text-sm">
                {person.name} <span className="text-muted-foreground">({person.email})</span>
              </span>
              {primaryLeadId === person.id ? (
                <Lozenge tone="done" className="shrink-0">
                  {tw("primaryLead")}
                </Lozenge>
              ) : null}
            </span>
            {person.role === "owner" ? (
              <span className="text-xs text-muted-foreground">{t("memberImplicitLead")}</span>
            ) : (
              <Select
                value={rows.get(person.id) ?? NONE}
                disabled={!canManage || busy}
                onValueChange={(value) => setRole(person.id, value)}
              >
                <SelectTrigger aria-label={`${t("membersTitle")}: ${person.name}`} className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("memberNotListed")}</SelectItem>
                  <SelectItem value="viewer">{t("memberRoleViewer")}</SelectItem>
                  <SelectItem value="member">{t("memberRoleMember")}</SelectItem>
                  <SelectItem value="lead">{t("memberRoleLead")}</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        ))}
      </div>
      {canManage ? (
        <div className="mt-4 flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("memberChangesTitle")}</h3>
          {changes.length > 0 ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {changes.map((change) => (
                <li key={change.id} className="flex flex-wrap items-baseline gap-x-2 px-3 py-1.5 text-sm">
                  <span className="font-medium">
                    {t("memberChangeLine", { target: change.targetName, from: roleLabel(change.fromRole), to: roleLabel(change.toRole) })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("memberChangeBy", { actor: change.actorName, date: change.date })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noMemberChanges")}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
