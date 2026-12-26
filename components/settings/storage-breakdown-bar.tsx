import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type SegmentKey = "tickets" | "wiki" | "attachments" | "other";

export type StorageSegment = {
  key: SegmentKey;
  label: string;
  bytes: number;
};

const SAMPLE_SEGMENTS: readonly StorageSegment[] = [
  { key: "tickets", label: "Tickets", bytes: 2_100_000_000 },
  { key: "wiki", label: "Wiki", bytes: 1_400_000_000 },
  { key: "attachments", label: "Attachments", bytes: 890_000_000 },
  { key: "other", label: "Other", bytes: 410_000_000 },
];

const SEGMENT_STYLES: Record<SegmentKey, string> = {
  tickets: "bg-primary",
  wiki: "bg-type-task",
  attachments: "bg-priority-medium",
  other: "bg-border-strong",
};

function formatBytes(bytes: number) {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  return `${Math.round(bytes / 1_000_000)} MB`;
}

/** Segmented usage bar with a legend. Colors come from Warm Paper tokens, paired with labels. */
export function StorageBreakdownBar({
  segments = SAMPLE_SEGMENTS,
  total = 10_000_000_000,
}: {
  segments?: readonly StorageSegment[];
  total?: number;
}) {
  const t = useTranslations("workspace");
  const used = segments.reduce((sum, segment) => sum + segment.bytes, 0);
  const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  // Widths are shares of the LIMIT (so 0 MB is an empty bar and over-limit caps at 100%),
  // scaled down together when the total is exceeded so the proportions stay true.
  const rawWidths = segments.map((segment) => (total > 0 ? (segment.bytes / total) * 100 : 0));
  const rawSum = rawWidths.reduce((sum, width) => sum + width, 0);
  const scale = rawSum > 100 ? 100 / rawSum : 1;

  return (
    <div data-slot="storage-breakdown-bar" className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{t("storage")}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("storageUsed", { used: formatBytes(used), total: formatBytes(total) })}
        </span>
      </div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-rail"
        role="img"
        aria-label={t("storagePercentAria", { percent: Math.round(percent) })}
      >
        {segments.map((segment, index) => (
          <div
            key={segment.key}
            className={cn("h-full", SEGMENT_STYLES[segment.key])}
            style={{ width: `${(rawWidths[index] ?? 0) * scale}%` }}
            title={t("segmentTitle", { label: segment.label, size: formatBytes(segment.bytes) })}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {segments.map((segment) => (
          <span key={segment.key} className="flex items-center gap-1.5 text-xs">
            <span className={cn("size-2 rounded-md", SEGMENT_STYLES[segment.key])} aria-hidden="true" />
            <span className="text-muted-foreground">{segment.label}</span>
            <span className="font-medium tabular-nums">{formatBytes(segment.bytes)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
