"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LinkableTicket } from "@/lib/tickets/types";
import { RELATION_KEYS, type TicketRelation } from "./linked-tickets";
import { TicketSearch } from "./ticket-search/ticket-search";

export type { LinkableTicket };

const RELATIONS: TicketRelation[] = ["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"];

type LinkTicketFormProps = {
  /** The workspace the search runs in; unused when `tickets` is filtered locally. */
  workspaceId?: string;
  tickets?: LinkableTicket[];
  /** When provided, results come from this search (debounced) instead of filtering `tickets`. */
  searchTickets?: (query: string) => Promise<LinkableTicket[]>;
  /** `false` holds the first search back, for a form that sits folded in the page and may never be opened. */
  enabled?: boolean;
  /** Hides results that cannot be linked here, for example the ticket itself. */
  exclude?: (ticket: LinkableTicket) => boolean;
  /** Return false to keep the form open after a failed link. */
  onLink?: (ticket: LinkableTicket, relation: TicketRelation) => boolean | undefined | Promise<boolean | undefined>;
  /** Called after a successful link, to close the surrounding dialog. */
  onDone?: () => void;
  onCancel?: () => void;
  /** The in-page layout: label above the field and small buttons. */
  compact?: boolean;
};

/**
 * The link-ticket body (search, relation, results, actions) without a dialog
 * around it, so the same form works inline in the ticket page and in the dialog.
 */
export function LinkTicketForm({
  workspaceId,
  tickets = [],
  searchTickets,
  exclude,
  enabled = true,
  onLink,
  onDone,
  onCancel,
  compact,
}: LinkTicketFormProps) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const relationId = React.useId();
  const [relation, setRelation] = React.useState<TicketRelation>("relates to");
  // The chosen ticket itself, not just its id: a new search must not silently drop the choice.
  const [selected, setSelected] = React.useState<LinkableTicket | null>(null);
  const [linking, setLinking] = React.useState(false);

  const link = async () => {
    if (!selected || linking) return;
    setLinking(true);
    try {
      const result = await onLink?.(selected, relation);
      if (result === false) return;
      onDone?.();
      setSelected(null);
    } catch {
      // The onLink implementation toasts the failure; the form stays open with the selection intact so the user can retry.
    } finally {
      setLinking(false);
    }
  };

  return (
    <div data-slot="link-ticket-form" className="flex flex-col gap-3">
      <div className={compact ? "grid gap-1.5" : "grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2"}>
        {compact ? (
          <Label htmlFor={relationId}>{t("relation")}</Label>
        ) : (
          <label htmlFor={relationId} className="text-xs text-muted-foreground">
            {t("relation")}
          </label>
        )}
        <Select value={relation} disabled={linking} onValueChange={(value) => setRelation(value as TicketRelation)}>
          <SelectTrigger id={relationId} aria-label={t("relation")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RELATIONS.map((item) => (
              <SelectItem key={item} value={item}>
                {te(RELATION_KEYS[item])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <TicketSearch
        workspaceId={workspaceId}
        search={searchTickets}
        items={tickets}
        enabled={enabled}
        exclude={exclude}
        selectedId={selected?.id ?? null}
        pin={selected}
        inputLabel={t("searchTickets")}
        onPick={setSelected}
        disabled={linking}
        collapseResults
      />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant={compact ? "ghost" : "secondary"}
            size={compact ? "sm" : "default"}
            disabled={linking}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
        ) : null}
        <Button
          type="button"
          size={compact ? "sm" : "default"}
          disabled={!selected || linking}
          aria-busy={linking || undefined}
          onClick={() => void link()}
        >
          {linking ? t("linking") : t("linkTicket")}
        </Button>
      </div>
    </div>
  );
}
