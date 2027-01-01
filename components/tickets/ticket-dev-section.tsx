"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { removeDevLinkAction } from "@/app/actions/integrations";
import { DevelopmentPanel, type DevLink as PanelLink } from "@/components/tickets/dev-link-panel";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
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
import type { DevLinkView } from "@/lib/devlinks/service";
import { formatDateTime } from "@/lib/format/date";

const STATE_TONE: Record<DevLinkView["state"], PanelLink["stateTone"]> = {
  open: "progress",
  draft: "neutral",
  merged: "done",
  closed: "neutral",
  active: "progress",
  failed: "danger",
  success: "done",
  unknown: "neutral",
};

function detailOf(link: DevLinkView): string | undefined {
  const detail = link.detail;
  if (!detail) return undefined;
  // A deployment is titled by its environment; the rest says what was deployed.
  const parts = ["branch", "sha", "author", "ref"]
    .map((key) => detail[key])
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** A PR/MR whose latest checks failed: derived from detail, since link state stays open/merged. */
export function checksFailedOf(link: DevLinkView): boolean {
  return (link.kind === "pr" || link.kind === "mr") && link.detail?.checks === "failed";
}

/** Review status worth showing: only while the PR/MR can still be reviewed. */
function reviewOf(link: DevLinkView): "changesRequested" | "approved" | "reviewRequested" | null {
  if ((link.kind !== "pr" && link.kind !== "mr") || (link.state !== "open" && link.state !== "draft")) return null;
  const review = link.detail?.review;
  if (review === "changes_requested") return "changesRequested";
  if (review === "approved") return "approved";
  return review === "review_requested" ? "reviewRequested" : null;
}

/** Deployments reuse the link states but read differently. */
const DEPLOY_LABEL: Partial<Record<DevLinkView["state"], "deploying" | "deployed" | "deployFailed" | "deployCanceled">> = {
  active: "deploying",
  success: "deployed",
  failed: "deployFailed",
  closed: "deployCanceled",
};

const REVIEW_TONE = { changesRequested: "danger", approved: "done", reviewRequested: "progress" } as const;

/** Development panel section (G4): linked branches/PRs/commits for this ticket. */
export function TicketDevSection({
  links,
  workspaceId,
  ticketKey,
  canEdit,
}: {
  links: DevLinkView[];
  workspaceId?: string;
  ticketKey?: string;
  /** Offers unlinking; needs the two ids above. */
  canEdit?: boolean;
}) {
  const t = useTranslations("tickets");
  const locale = useLocale();
  // Empty means hidden: no repository activity, no section.
  if (links.length === 0) return null;
  const panelLinks: PanelLink[] = links.map((link) => {
    // A commit shows a result only when a check actually ran (older rows were all stored as "success").
    const noCheck = link.kind === "commit" && !link.detail?.checks;
    const checksFailed = checksFailedOf(link);
    const review = checksFailed ? null : reviewOf(link);
    const deploy = link.kind === "deployment" ? DEPLOY_LABEL[link.state] : undefined;
    const deployedAt = link.kind === "deployment" && typeof link.detail?.at === "string" ? link.detail.at : null;
    return {
      id: link.id,
      kind: link.kind,
      label: link.title,
      detail: detailOf(link),
      stateLabel: noCheck
        ? undefined
        : checksFailed
          ? t("devState.checksFailed")
          : review
            ? t(`devState.${review}`)
            : deploy
              ? t(`devState.${deploy}`)
              : link.kind === "commit" && link.state === "unknown"
                ? undefined
                : t(`devState.${link.state}` as "devState.open"),
      stateTone: checksFailed ? "danger" : review ? REVIEW_TONE[review] : STATE_TONE[link.state],
      href: link.url ?? undefined,
      time: formatDateTime(deployedAt ?? link.lastSeenAt, locale),
    };
  });
  if (!canEdit || !workspaceId || !ticketKey) return <DevelopmentPanel links={panelLinks} />;
  return <UnlinkablePanel links={panelLinks} workspaceId={workspaceId} ticketKey={ticketKey} />;
}

/** The panel with its unlink buttons and confirmation. */
function UnlinkablePanel({ links, workspaceId, ticketKey }: { links: PanelLink[]; workspaceId: string; ticketKey: string }) {
  const t = useTranslations("tickets");
  const refresh = useTicketRefresh();
  const terr = useTranslations("errors");
  const [removing, setRemoving] = React.useState<PanelLink | null>(null);
  const [busy, setBusy] = React.useState(false);
  const remove = async (link: PanelLink) => {
    setBusy(true);
    try {
      const result = await removeDevLinkAction({ workspaceId, key: ticketKey, linkId: link.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRemoving(null);
      toast.success(t("devLinkRemoved"));
      refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DevelopmentPanel links={links} onRemove={setRemoving} />
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && !busy && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("devLinkRemoveTitle", { key: ticketKey })}</AlertDialogTitle>
            <AlertDialogDescription>{t("devLinkRemoveBody", { label: removing?.label ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (removing) void remove(removing);
              }}
            >
              {t("devLinkRemove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
