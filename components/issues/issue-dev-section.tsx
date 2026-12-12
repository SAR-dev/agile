"use client";

import { useLocale, useTranslations } from "next-intl";
import { DevelopmentPanel, type DevLink as PanelLink } from "@/components/issues/dev-link-panel";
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

/** Development panel section (G4): linked branches/PRs/commits for this issue. */
export function IssueDevSection({ links }: { links: DevLinkView[] }) {
  const t = useTranslations("issues");
  const locale = useLocale();
  const panelLinks: PanelLink[] = links.map((link) => ({
    id: link.id,
    kind: link.kind,
    label: link.title,
    detail: detailOf(link),
    stateLabel: t(`devState.${link.state}` as "devState.open"),
    stateTone: STATE_TONE[link.state],
    href: link.url ?? undefined,
    time: formatDateTime(link.lastSeenAt, locale),
  }));
  return <DevelopmentPanel links={panelLinks} />;
}
