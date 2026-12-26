"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  acceptTriageAction,
  declineTriageAction,
  mergeTriageAction,
  searchLinkableTicketsAction,
  snoozeTriageAction,
} from "@/app/actions/tickets";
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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SnoozeMenu } from "@/components/ui/snooze-menu";
import { TicketKey } from "@/components/ui/ticket-meta";
import { isTypingTarget } from "@/lib/client/is-typing-target";
import { computeSnoozeUntil, type SnoozeChoice } from "@/lib/notifications/snooze";
import type { LinkableTicket } from "@/lib/tickets/types";
import { cn, formatTicketKey } from "@/lib/utils";

export type TriageItem = {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  title: string;
  typeName: string;
  priority: string;
  statusName: string;
  assigneeName: string;
  reporterName: string;
  createdLabel: string;
  /** Decline and merge archive the ticket, so they follow `ticket:delete`. */
  canArchive: boolean;
};

/** Triage queue (B1): FIFO accept / decline / merge-as-duplicate / snooze, keys 1/2/3/H. */
export function TriageClient({
  workspaceId,
  workspaceSlug,
  canEdit,
  snoozedCount,
  items,
}: {
  workspaceId: string;
  workspaceSlug: string;
  canEdit: boolean;
  snoozedCount: number;
  items: TriageItem[];
}) {
  const router = useRouter();
  const t = useTranslations("triage");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [current, setCurrent] = React.useState(0);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [declining, setDeclining] = React.useState<TriageItem | null>(null);
  const [merging, setMerging] = React.useState<TriageItem | null>(null);
  const [mergeQuery, setMergeQuery] = React.useState("");
  const [mergeResults, setMergeResults] = React.useState<LinkableTicket[]>([]);
  const [mergeError, setMergeError] = React.useState<string | null>(null);
  const searchTimer = React.useRef<number | undefined>(undefined);

  React.useEffect(() => {
    setCurrent((index) => Math.min(index, Math.max(0, items.length - 1)));
  }, [items.length]);

  // One action at a time: busyKey disables every row's buttons, and the
  // finally block guarantees the queue never wedges on a thrown error.
  // Callers toast server errors themselves; `onSuccess` is the only place
  // dialogs close, so a failure keeps the user's context and input.
  const run = async (key: string, action: () => Promise<{ ok: boolean }>, doneMessage: string, onSuccess?: () => void) => {
    setBusyKey(key);
    try {
      const result = await action();
      if (!result.ok) return;
      onSuccess?.();
      toast.success(doneMessage);
      router.refresh();
    } catch {
      toast.error(te("unexpected"));
    } finally {
      setBusyKey(null);
    }
  };

  const accept = (item: TriageItem) =>
    run(
      item.key,
      async () => {
        const result = await acceptTriageAction({ workspaceId, key: item.key });
        if (!result.ok) toast.error(result.error.message);
        return result;
      },
      t("accepted"),
    );

  const decline = (item: TriageItem) => {
    void run(
      item.key,
      async () => {
        const result = await declineTriageAction({ workspaceId, key: item.key });
        if (!result.ok) toast.error(result.error.message);
        return result;
      },
      t("declined"),
      () => setDeclining(null),
    );
  };

  const snooze = (item: TriageItem, choice: SnoozeChoice) => {
    const until = computeSnoozeUntil(choice);
    if (!until) return;
    void run(
      item.key,
      async () => {
        const result = await snoozeTriageAction({ workspaceId, key: item.key, until: until.toISOString() });
        if (!result.ok) toast.error(result.error.message);
        return result;
      },
      t("snoozed"),
    );
  };

  const mergeInto = (target: LinkableTicket) => {
    if (!merging) return;
    const source = merging;
    void run(
      source.key,
      async () => {
        const result = await mergeTriageAction({
          workspaceId,
          key: source.key,
          targetKey: formatTicketKey(target.projectKey, target.number),
        });
        if (!result.ok) toast.error(result.error.message);
        return result;
      },
      t("merged"),
      () => setMerging(null),
    );
  };

  const openMerge = (item: TriageItem) => {
    setMerging(item);
    setMergeQuery("");
    setMergeResults([]);
    setMergeError(null);
  };

  const onMergeQuery = (value: string) => {
    setMergeQuery(value);
    setMergeError(null);
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await searchLinkableTicketsAction({ workspaceId, query: value.trim() });
          if (result.ok) {
            setMergeResults(result.data);
          } else {
            setMergeResults([]);
            setMergeError(result.error.message);
          }
        } catch {
          setMergeResults([]);
          setMergeError(te("unexpected"));
        }
      })();
    }, 250);
  };

  // Keyboard triage: 1 accept, 2 decline, 3 merge, H snooze, arrows move.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!canEdit || busyKey || declining || merging) return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      const item = items[current];
      if (!item) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setCurrent((index) => Math.min(index + 1, items.length - 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setCurrent((index) => Math.max(0, index - 1));
      } else if (event.key === "1") {
        event.preventDefault();
        void accept(item);
      } else if (event.key === "2" && item.canArchive) {
        event.preventDefault();
        setDeclining(item);
      } else if (event.key === "3" && item.canArchive) {
        event.preventDefault();
        openMerge(item);
      } else if (event.key === "h" || event.key === "H") {
        event.preventDefault();
        document.querySelector<HTMLElement>(`[data-triage-snooze="${CSS.escape(item.key)}"] button`)?.click();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <EmptyState title={t("empty")} />
        {snoozedCount > 0 ? <p className="text-xs text-muted-foreground">{t("snoozedCount", { count: snoozedCount })}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {t("keysHint")}
        {snoozedCount > 0 ? ` · ${t("snoozedCount", { count: snoozedCount })}` : ""}
      </p>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {items.map((item, index) => (
          <div key={item.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", index === current && "bg-primary-subtle/50")}>
            <TicketKey projectKey={item.projectKey} number={item.number} />
            <Link
              href={`/w/${workspaceSlug}/tickets/${item.key}`}
              className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary hover:underline"
            >
              {item.title}
            </Link>
            <span className="hidden text-xs text-muted-foreground md:inline">
              {item.typeName} · {item.statusName} · {item.assigneeName} · {item.createdLabel}
            </span>
            {canEdit ? (
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" disabled={busyKey !== null} onClick={() => void accept(item)}>
                  {t("accept")}
                </Button>
                {item.canArchive ? (
                  <Button type="button" variant="secondary" size="sm" disabled={busyKey !== null} onClick={() => openMerge(item)}>
                    {t("merge")}
                  </Button>
                ) : null}
                <span data-triage-snooze={item.key}>
                  <SnoozeMenu iconOnly disabled={busyKey !== null} onSnooze={(choice) => snooze(item, choice)} />
                </span>
                {item.canArchive ? (
                  <Button type="button" variant="ghost" size="sm" disabled={busyKey !== null} onClick={() => setDeclining(item)}>
                    {t("decline")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <AlertDialog open={declining !== null} onOpenChange={(open) => !open && busyKey === null && setDeclining(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("declineTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("declineBody", { key: declining?.key ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyKey !== null}>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!declining || busyKey !== null}
              onClick={() => declining && decline(declining)}
            >
              {t("decline")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={merging !== null} onOpenChange={(open) => !open && busyKey === null && setMerging(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t("merge")} — {merging?.key ?? ""}
            </DialogTitle>
          </DialogHeader>
          <Input
            aria-label={t("mergeSearch")}
            placeholder={t("mergeSearch")}
            value={mergeQuery}
            autoFocus
            onChange={(event) => onMergeQuery(event.target.value)}
          />
          {mergeError ? (
            <p role="alert" className="text-sm text-destructive">
              {mergeError}
            </p>
          ) : null}
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {mergeResults
              .filter((candidate) => formatTicketKey(candidate.projectKey, candidate.number) !== merging?.key)
              .map((candidate) => (
                <Button
                  key={candidate.id}
                  type="button"
                  variant="secondary"
                  disabled={busyKey !== null}
                  onClick={() => mergeInto(candidate)}
                >
                  <TicketKey projectKey={candidate.projectKey} number={candidate.number} /> {candidate.title}
                </Button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
