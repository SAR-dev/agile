"use client";

import { useLocale, useTranslations } from "next-intl";
import { DevelopmentPanel, type DevLink as PanelLink } from "@/components/tickets/dev-link-panel";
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
  const parts = ["branch", "sha", "author", "ref"]
    .map((key) => detail[key])
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** A PR/MR whose latest checks failed: derived from detail, since link state stays open/merged. */
export function checksFailedOf(link: DevLinkView): boolean {
  return (link.kind === "pr" || link.kind === "mr") && link.detail?.checks === "failed";
}

/** Development panel section (G4): linked branches/PRs/commits for this ticket. */
export function TicketDevSection({ links }: { links: DevLinkView[] }) {
  const t = useTranslations("tickets");
  const locale = useLocale();
  // Empty means hidden: no repository activity, no section.
  if (links.length === 0) return null;
  const panelLinks: PanelLink[] = links.map((link) => {
    const checksFailed = checksFailedOf(link);
    return {
      id: link.id,
      kind: link.kind,
      label: link.title,
      detail: detailOf(link),
      stateLabel: checksFailed ? t("devState.checksFailed") : t(`devState.${link.state}` as "devState.open"),
      stateTone: checksFailed ? "danger" : STATE_TONE[link.state],
      href: link.url ?? undefined,
      time: formatDateTime(link.lastSeenAt, locale),
    };
  });
  return <DevelopmentPanel links={panelLinks} />;
}
