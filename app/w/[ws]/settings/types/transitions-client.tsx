"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { setTransitionsAction } from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TransitionMatrix } from "@/components/ui/transition-matrix";
import { TRANSITION_REQUIRED_FIELDS } from "@/lib/workspaces/transition-required-fields";
import type { StatusTransitionView } from "@/lib/workspaces/transitions";

type StatusOption = { id: string; key: string; name: string };
type TypeOption = { id: string; key: string; name: string };
type EdgeDraft = { fromKey: string; toKey: string; requiredFields: string[] };

const REQUIRED_LABEL_KEYS = {
  title: "fieldTitle",
  description: "fieldDescription",
  assigneeId: "fieldAssignee",
  startDate: "fieldStartDate",
  dueDate: "fieldDueDate",
  estimate: "fieldEstimate",
  labels: "fieldLabels",
} as const;

/**
 * Legal status transitions per ticket type (D2): the Wave 0 matrix edits the
 * edge set for the selected type; required fields are chosen per edge below.
 * Saving an empty set restores unrestricted movement for that type.
 */
export function TransitionsClient({
  slug,
  types,
  statuses,
  initial,
  canManage,
}: {
  slug: string;
  types: TypeOption[];
  statuses: StatusOption[];
  initial: StatusTransitionView[];
  canManage: boolean;
}) {
  const t = useTranslations("workspace");
  const ti = useTranslations("tickets");
  const [typeId, setTypeId] = React.useState(types[0]?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  const [edgesByType, setEdgesByType] = React.useState<Record<string, EdgeDraft[]>>(() => {
    const grouped: Record<string, EdgeDraft[]> = {};
    for (const row of initial) {
      const list = grouped[row.typeId] ?? [];
      const from = statuses.find((status) => status.id === row.fromStatusId);
      const to = statuses.find((status) => status.id === row.toStatusId);
      if (from && to) list.push({ fromKey: from.key, toKey: to.key, requiredFields: row.requiredFields });
      grouped[row.typeId] = list;
    }
    return grouped;
  });

  const statusByKey = new Map(statuses.map((status) => [status.key, status]));
  const edges = edgesByType[typeId] ?? [];
  const requiredLabel = (field: string) => ti(REQUIRED_LABEL_KEYS[field as keyof typeof REQUIRED_LABEL_KEYS] ?? "fieldTitle");

  const setEdges = (next: EdgeDraft[]) => setEdgesByType((prev) => ({ ...prev, [typeId]: next }));

  const toggleEdge = (fromKey: string, toKey: string, allowed: boolean) => {
    if (allowed) setEdges([...edges, { fromKey, toKey, requiredFields: [] }]);
    else setEdges(edges.filter((edge) => !(edge.fromKey === fromKey && edge.toKey === toKey)));
  };

  const toggleRequired = (edge: EdgeDraft, field: string, on: boolean) => {
    setEdges(
      edges.map((candidate) =>
        candidate === edge
          ? {
              ...candidate,
              requiredFields: on ? [...candidate.requiredFields, field] : candidate.requiredFields.filter((entry) => entry !== field),
            }
          : candidate,
      ),
    );
  };

  const save = async () => {
    setBusy(true);
    const result = await setTransitionsAction({
      slug,
      typeId,
      transitions: edges.flatMap((edge) => {
        const from = statusByKey.get(edge.fromKey);
        const to = statusByKey.get(edge.toKey);
        return from && to ? [{ fromStatusId: from.id, toStatusId: to.id, requiredFields: edge.requiredFields }] : [];
      }),
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("transitionsSaved"));
  };

  if (types.length === 0 || statuses.length === 0) return null;

  const orderedEdges = [...edges].sort((a, b) => {
    const byFrom = statuses.findIndex((status) => status.key === a.fromKey) - statuses.findIndex((status) => status.key === b.fromKey);
    return byFrom !== 0
      ? byFrom
      : statuses.findIndex((status) => status.key === a.toKey) - statuses.findIndex((status) => status.key === b.toKey);
  });

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("transitionsTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("transitionsHint")}</p>
      <div className="mt-3 grid max-w-xs gap-1.5">
        <Label htmlFor="transition-type">{t("transitionsType")}</Label>
        <Select value={typeId} onValueChange={setTypeId}>
          <SelectTrigger id="transition-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {types.map((type) => (
              <SelectItem key={type.id} value={type.id}>
                {type.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-4">
        <TransitionMatrix
          statuses={statuses.map((status) => status.key)}
          labelFor={(key) => statusByKey.get(key)?.name ?? key}
          transitions={edges.map((edge) => ({
            from: edge.fromKey,
            to: edge.toKey,
            requiredField: edge.requiredFields.length > 0 ? edge.requiredFields.map(requiredLabel).join(", ") : undefined,
          }))}
          onToggle={canManage ? toggleEdge : undefined}
          disabled={!canManage || busy}
        />
      </div>
      {edges.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">{t("transitionsUnrestricted")}</p> : null}

      {orderedEdges.length > 0 ? (
        <div className="mt-4 flex flex-col gap-2">
          {orderedEdges.map((edge) => (
            <div key={`${edge.fromKey}→${edge.toKey}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-medium">
                {statusByKey.get(edge.fromKey)?.name ?? edge.fromKey} → {statusByKey.get(edge.toKey)?.name ?? edge.toKey}
              </span>
              <span className="text-xs text-muted-foreground">{t("transitionsRequires")}</span>
              {TRANSITION_REQUIRED_FIELDS.map((field) => {
                const id = `req-${edge.fromKey}-${edge.toKey}-${field}`;
                return (
                  <span key={field} className="flex items-center gap-1.5">
                    <Checkbox
                      id={id}
                      checked={edge.requiredFields.includes(field)}
                      disabled={!canManage || busy}
                      onCheckedChange={(checked) => toggleRequired(edge, field, checked === true)}
                    />
                    <Label htmlFor={id} className="font-normal">
                      {requiredLabel(field)}
                    </Label>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {canManage ? (
        <div className="mt-4">
          <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
            {t("transitionsSave")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
