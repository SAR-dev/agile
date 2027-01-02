import { useTranslations } from "next-intl";

/** The deployment in one still picture (docs/architecture.md). Fixed SVG coordinates, viewBox 0 0 1000 420. */
const NODES = [
  ["browser", 30, 176, 150],
  ["proxy", 230, 176, 150],
  ["app", 440, 60, 180],
  ["worker", 440, 250, 180],
  ["ai", 440, 340, 180],
  ["db", 750, 30, 220],
  ["storage", 750, 150, 220],
  ["smtp", 750, 300, 220],
] as const;

const EDGES = [
  "M180 204H230",
  "M380 192C415 192 405 88 440 88",
  // Proxy to file storage, routed between the app and the worker so it crosses no box.
  "M380 216C520 216 620 178 750 178",
  "M620 74C680 74 690 50 750 50",
  "M620 96C680 96 690 166 750 166",
  "M620 264C700 264 680 72 750 72",
  "M620 280C690 280 690 194 750 194",
  "M620 296C680 296 690 328 750 328",
];

export function HomeDiagram() {
  const t = useTranslations("landing.home.arch");
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-muted p-4 md:p-6">
      <svg viewBox="0 0 1000 420" role="img" aria-label={t("label")} className="h-auto w-full min-w-[640px]">
        <g fill="none" stroke="var(--primary)" strokeWidth={1.5}>
          {EDGES.map((d) => (
            <path key={d} d={d} />
          ))}
          {/* The optional AI server. */}
          <path d="M470 116C405 170 405 368 440 368" strokeDasharray="5 5" />
        </g>
        {NODES.map(([id, x, y, w]) => (
          <g key={id} textAnchor="middle">
            <rect
              x={x}
              y={y}
              width={w}
              height={56}
              rx={8}
              fill="var(--card)"
              stroke="var(--border-strong)"
              strokeDasharray={id === "ai" ? "5 5" : undefined}
            />
            <text x={x + w / 2} y={y + 24} fontSize={14} fontWeight={600} fill="var(--foreground)">
              {t(`${id}.title`)}
            </text>
            <text x={x + w / 2} y={y + 43} fontSize={12} fill="var(--muted-foreground)">
              {t(`${id}.text`)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
