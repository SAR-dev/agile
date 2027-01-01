"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  applyRolePresetAction,
  bulkSetProjectMembersAction,
  copyProjectTeamAction,
  decideAccessRequestAction,
  setProjectMemberAction,
  setProjectRestrictedAction,
} from "@/app/actions/projects";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { type PerItemResult, PerItemResults } from "@/components/ui/per-item-results";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ProjectRole } from "@/lib/permissions/can";
import type { AccessRequestView } from "@/lib/projects/access-requests";
import type { ProjectMemberView } from "@/lib/projects/members";
import { deriveRolePreset, ROLE_PRESETS, type RolePreset } from "@/lib/projects/role-presets";
import { useUnsavedGuard } from "./use-unsaved-guard";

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
 * Per-project membership (Phase 11): rows assign roles; the restricted switch
 * decides whether unlisted workspace members keep access.
 */
export function ProjectMembersClient({
  workspaceId,
  projectKey,
  people,
  initial,
  restricted,
  primaryLeadId,
  canManage,
  changes = [],
  projects = [],
  accessRequests = [],
}: {
  workspaceId: string;
  projectKey: string;
  people: Person[];
  initial: ProjectMemberView[];
  restricted: boolean;
  /** The project's primary lead (`projects.lead_id`), marked when listed (E1). */
  primaryLeadId?: string | null;
  canManage: boolean;
  /** Recent role-change audit rows (E3); empty for viewers who cannot manage members. */
  changes?: MemberChangeRow[];
  /** Workspace projects offered as copy-team sources (E9). */
  projects?: { key: string; name: string }[];
  /** Access requests for this project (E10); pending first. */
  accessRequests?: AccessRequestView[];
}) {
  const t = useTranslations("projectSettings");
  const terr = useTranslations("errors");
  const tw = useTranslations("sharedUi.members");
  const router = useRouter();
  const [rows, setRows] = React.useState(new Map(initial.map((row) => [row.userId, row.role])));
  const [busy, setBusy] = React.useState(false);
  const [presetDraft, setPresetDraft] = React.useState<RolePreset>("open");
  const [presetBusy, setPresetBusy] = React.useState(false);
  const [bulkText, setBulkText] = React.useState("");
  /** The list as last submitted; only a newer, unsent list counts as unsaved. */
  const [sentBulkText, setSentBulkText] = React.useState("");
  useUnsavedGuard(bulkText.trim() !== "" && bulkText !== sentBulkText);
  const [bulkRole, setBulkRole] = React.useState<ProjectRole>("member");
  const [copyFrom, setCopyFrom] = React.useState("");
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [bulkResults, setBulkResults] = React.useState<PerItemResult[]>([]);
  const [lastBatch, setLastBatch] = React.useState<
    { kind: "bulk"; emails: string[]; role: ProjectRole } | { kind: "copy"; from: string } | null
  >(null);

  React.useEffect(() => setRows(new Map(initial.map((row) => [row.userId, row.role]))), [initial]);

  const setRole = async (userId: string, value: string) => {
    const role = value === NONE ? null : (value as ProjectRole);
    setBusy(true);
    try {
      const result = await setProjectMemberAction({ workspaceId, projectKey, userId, role });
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
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const [restrictBusy, setRestrictBusy] = React.useState(false);
  const toggleRestricted = async (next: boolean) => {
    setRestrictBusy(true);
    try {
      const result = await setProjectRestrictedAction({ workspaceId, key: projectKey, restricted: next });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t(next ? "restrictedOn" : "restrictedOff"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setRestrictBusy(false);
    }
  };

  const currentPreset = deriveRolePreset(
    restricted,
    [...rows.entries()].map(([userId, role]) => ({ userId, role })),
    people,
    primaryLeadId ?? null,
  );
  const [decidingId, setDecidingId] = React.useState<string | null>(null);

  const decideRequest = async (request: AccessRequestView, approve: boolean) => {
    if (decidingId) return;
    setDecidingId(request.id);
    try {
      const result = await decideAccessRequestAction({ workspaceId, key: projectKey, requestId: request.id, approve });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(approve ? t("accessApproved") : t("accessDeclined"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDecidingId(null);
    }
  };

  const applyPreset = async () => {
    setPresetBusy(true);
    try {
      const result = await applyRolePresetAction({ workspaceId, key: projectKey, preset: presetDraft });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("rolePresetApplied", { count: result.data.changedCount }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setPresetBusy(false);
    }
  };

  const resultMessage = (code: string) =>
    code === "applied"
      ? t("bulkApplied")
      : code === "unknown_email"
        ? t("bulkUnknownEmail")
        : code === "invalid_email"
          ? t("bulkInvalidEmail")
          : code === "duplicate"
            ? t("bulkDuplicate")
            : code === "already"
              ? t("bulkAlready")
              : code === "deactivated"
                ? t("bulkDeactivated")
                : code;

  type ServerResult = { email: string; userId: string | null; status: "success" | "failed" | "skipped"; message: string };
  const applyResults = (serverResults: ServerResult[]) => {
    setBulkResults(
      serverResults.map((result, index) => ({
        id: `${result.email}-${index}`,
        label: result.email,
        status: result.status,
        message: resultMessage(result.message),
      })),
    );
    router.refresh();
  };

  const parseEmails = (text: string) =>
    text
      .split(/[\s,;]+/)
      .map((token) => token.trim())
      .filter(Boolean);

  const runBulk = async (emails: string[], role: ProjectRole) => {
    setBulkBusy(true);
    setLastBatch({ kind: "bulk", emails, role });
    try {
      const result = await bulkSetProjectMembersAction({
        workspaceId,
        projectKey,
        entries: emails.map((email) => ({ email, role })),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      for (const row of result.data) {
        if (row.status === "success" && row.userId) {
          setRows((prev) => new Map(prev).set(row.userId as string, role));
        }
      }
      applyResults(result.data);
      setSentBulkText(bulkText);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBulkBusy(false);
    }
  };

  const runCopy = async (from: string) => {
    setBulkBusy(true);
    setLastBatch({ kind: "copy", from });
    try {
      const result = await copyProjectTeamAction({ workspaceId, projectKey, fromProjectKey: from });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      applyResults(result.data);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBulkBusy(false);
    }
  };

  const retryFailed = () => {
    if (!lastBatch) return;
    if (lastBatch.kind === "copy") {
      void runCopy(lastBatch.from);
      return;
    }
    const failedEmails = bulkResults.filter((row) => row.status === "failed").map((row) => row.label);
    if (failedEmails.length > 0) void runBulk(failedEmails, lastBatch.role);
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
      <div className="mt-3 flex items-start gap-3 rounded-lg border border-border px-3 py-2">
        <Switch
          id="project-restricted"
          checked={restricted}
          disabled={!canManage || restrictBusy}
          onCheckedChange={(next) => void toggleRestricted(next)}
        />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor="project-restricted">{t("restrictedLabel")}</Label>
          <p className="text-xs text-muted-foreground">{t("restrictedHint")}</p>
        </div>
      </div>
      {canManage ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <span className="text-sm font-medium">{t("rolePreset")}</span>
          <Lozenge>
            {t(
              currentPreset === "custom"
                ? "rolePresetCustom"
                : currentPreset === "open"
                  ? "rolePresetOpen"
                  : currentPreset === "core-team"
                    ? "rolePresetCoreTeam"
                    : "rolePresetStakeholders",
            )}
          </Lozenge>
          <Select value={presetDraft} onValueChange={(value) => setPresetDraft(value as RolePreset)} disabled={presetBusy}>
            <SelectTrigger aria-label={t("rolePreset")} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLE_PRESETS.map((preset) => (
                <SelectItem key={preset} value={preset}>
                  {t(preset === "open" ? "rolePresetOpen" : preset === "core-team" ? "rolePresetCoreTeam" : "rolePresetStakeholders")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={presetBusy || presetDraft === currentPreset}
            onClick={() => void applyPreset()}
          >
            {t("rolePresetApply")}
          </Button>
          <p className="w-full text-xs text-muted-foreground">{t("rolePresetHint")}</p>
        </div>
      ) : null}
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
                onValueChange={(value) => void setRole(person.id, value)}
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
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bulk-member-emails">{t("bulkEmailsLabel")}</Label>
            <Textarea
              id="bulk-member-emails"
              rows={3}
              value={bulkText}
              onChange={(event) => setBulkText(event.target.value)}
              placeholder={t("bulkEmailsPlaceholder")}
            />
            <p className="text-xs text-muted-foreground">{t("bulkEmailsHint")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={bulkRole} onValueChange={(value) => setBulkRole(value as ProjectRole)} disabled={bulkBusy}>
              <SelectTrigger aria-label={t("bulkRole")} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="viewer">{t("memberRoleViewer")}</SelectItem>
                <SelectItem value="member">{t("memberRoleMember")}</SelectItem>
                <SelectItem value="lead">{t("memberRoleLead")}</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              disabled={bulkBusy || parseEmails(bulkText).length === 0}
              onClick={() => void runBulk(parseEmails(bulkText), bulkRole)}
            >
              {t("bulkAdd")}
            </Button>
          </div>
          {projects.filter((project) => project.key !== projectKey).length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="copy-team-from">{t("copyTeamFrom")}</Label>
              <Select value={copyFrom} onValueChange={setCopyFrom} disabled={bulkBusy}>
                <SelectTrigger id="copy-team-from" aria-label={t("copyTeamFrom")} className="w-52">
                  <SelectValue placeholder={t("copyTeamFrom")} />
                </SelectTrigger>
                <SelectContent>
                  {projects
                    .filter((project) => project.key !== projectKey)
                    .map((project) => (
                      <SelectItem key={project.key} value={project.key}>
                        {project.name} ({project.key})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="secondary" size="sm" disabled={bulkBusy || !copyFrom} onClick={() => void runCopy(copyFrom)}>
                {t("copyTeamAction")}
              </Button>
            </div>
          ) : null}
          {bulkResults.length > 0 ? (
            <PerItemResults results={bulkResults} loading={bulkBusy} disabled={bulkBusy} onRetryFailed={retryFailed} />
          ) : null}
        </div>
      ) : null}
      {canManage && accessRequests.length > 0 ? (
        <div className="mt-4 flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("accessRequestsTitle")}</h3>
          <div className="divide-y divide-border rounded-lg border border-border">
            {accessRequests.map((request) => (
              <div key={request.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-medium">{request.userName}</span>
                  {request.message ? <span className="text-muted-foreground"> — {request.message}</span> : null}
                </span>
                {request.status === "pending" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={decidingId === request.id}
                      aria-busy={decidingId === request.id || undefined}
                      onClick={() => void decideRequest(request, true)}
                    >
                      {t("accessApprove")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      disabled={decidingId === request.id}
                      aria-busy={decidingId === request.id || undefined}
                      onClick={() => void decideRequest(request, false)}
                    >
                      {t("accessDeny")}
                    </Button>
                  </>
                ) : (
                  <Lozenge tone={request.status === "approved" ? "done" : "danger"}>
                    {request.status === "approved" ? t("accessStatusApproved") : t("accessStatusDeclined")}
                  </Lozenge>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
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
