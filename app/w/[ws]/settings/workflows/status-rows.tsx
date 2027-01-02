"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { hasEdge, moveStatus, removeStatus, setEdge, type WorkflowDraft } from "@/lib/workspaces/workflow-draft";

export type StatusOption = { id: string; name: string };

/** One row per status: where its tickets can move to, and whether anything can move into it. */
export function StatusRows({
  draft,
  statuses,
  canReorder,
  canRemove,
  disabled,
  onChange,
}: {
  draft: WorkflowDraft;
  /** The workflow's active statuses, in display order. */
  statuses: StatusOption[];
  canReorder: boolean;
  canRemove: boolean;
  disabled: boolean;
  onChange: (draft: WorkflowDraft) => void;
}) {
  const t = useTranslations("workflows");
  const visible = new Set(statuses.map((status) => status.id));

  const lockedShown = statuses.some((target) =>
    statuses.some((from) => from.id !== target.id && hasEdge(draft, null, target.id) && !hasEdge(draft, from.id, target.id)),
  );

  return (
    <>
      {lockedShown ? <p className="text-xs text-muted-foreground">{t("dashedHint")}</p> : null}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {statuses.map((status, index) => {
          const anyId = `any-${status.id}`;
          return (
            <li key={status.id} className="flex flex-col gap-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="mr-auto min-w-0 break-words text-sm font-semibold">{status.name}</h4>
                <Switch
                  id={anyId}
                  disabled={disabled}
                  checked={hasEdge(draft, null, status.id)}
                  onCheckedChange={(on) => onChange(setEdge(draft, null, status.id, on))}
                />
                <Label htmlFor={anyId} className="font-normal">
                  {t("fromAny")}
                </Label>
                {canReorder ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("moveUp", { status: status.name })}
                      disabled={disabled || index === 0}
                      onClick={() => onChange(moveStatus(draft, status.id, -1, visible))}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("moveDown", { status: status.name })}
                      disabled={disabled || index === statuses.length - 1}
                      onClick={() => onChange(moveStatus(draft, status.id, 1, visible))}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                  </>
                ) : null}
                {canRemove ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("removeStatus", { status: status.name })}
                    disabled={disabled || statuses.length === 1}
                    onClick={() => onChange(removeStatus(draft, status.id))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
              {/* biome-ignore lint/a11y/useSemanticElements: a labelled group of toggle buttons, not a form fieldset. */}
              <div role="group" aria-label={t("canMoveFrom", { status: status.name })} className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">{t("canMoveTo")}</span>
                {statuses
                  .filter((target) => target.id !== status.id)
                  .map((target) => {
                    const own = hasEdge(draft, status.id, target.id);
                    // Already open to everything: the chip shows it and cannot take it away.
                    const viaAny = !own && hasEdge(draft, null, target.id);
                    return (
                      <Button
                        key={target.id}
                        type="button"
                        size="sm"
                        variant={own || viaAny ? "subtle" : "secondary"}
                        className={viaAny ? "rounded-full border border-dashed border-primary disabled:opacity-100" : "rounded-full"}
                        aria-pressed={own || viaAny}
                        title={viaAny ? t("viaAny", { status: target.name }) : undefined}
                        disabled={disabled || viaAny}
                        onClick={() => onChange(setEdge(draft, status.id, target.id, !own))}
                      >
                        {target.name}
                      </Button>
                    );
                  })}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
