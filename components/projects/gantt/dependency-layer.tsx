"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import { type GanttRow, ROW_H, type Span, type Violation } from "./gantt-model";
import type { LinkDraft } from "./use-link-drag";

export type LinkRef = Violation;

function arrowPaths(x1: number, y1: number, x2: number, y2: number): { line: string; head: string } {
  const midX = Math.max(x1 + 12, x2 - 12);
  return {
    line: `M ${x1} ${y1} H ${midX} V ${y2} H ${x2 - 6}`,
    head: `M ${x2 - 6} ${y2 - 4} L ${x2} ${y2} L ${x2 - 6} ${y2 + 4}`,
  };
}

type Props = {
  originRef: React.RefObject<SVGSVGElement | null>;
  rows: GanttRow[];
  /** Line number of every row currently on screen. */
  lineIndex: ReadonlyMap<string, number>;
  spanOf: (row: GanttRow) => Span;
  ppd: number;
  width: number;
  height: number;
  top: number;
  selected: LinkRef | null;
  onSelect: (link: LinkRef, opener: SVGPathElement) => void;
  draft: LinkDraft | null;
};

/** `blocks` arrows between the bars on screen, plus the one being drawn. A violated arrow is dashed. */
export function DependencyLayer({ originRef, rows, lineIndex, spanOf, ppd, width, height, top, selected, onSelect, draft }: Props) {
  const t = useTranslations("roadmap");
  const byId = new Map(rows.map((row) => [row.id, row]));
  const y = (index: number) => index * ROW_H + ROW_H / 2;
  const source = draft ? byId.get(draft.sourceId) : undefined;
  const sourceLine = draft ? lineIndex.get(draft.sourceId) : undefined;

  return (
    <svg ref={originRef} className="pointer-events-none absolute left-0" style={{ top }} width={width} height={height}>
      <title>{t("ganttDependencies")}</title>
      {rows.flatMap((row) =>
        row.deps.map((depId) => {
          const pred = byId.get(depId);
          const predIdx = lineIndex.get(depId);
          const succIdx = lineIndex.get(row.id);
          if (!pred?.dated || !row.dated || predIdx === undefined || succIdx === undefined) return null;
          const predSpan = spanOf(pred);
          const succSpan = spanOf(row);
          const { line, head } = arrowPaths((predSpan.end + 1) * ppd, y(predIdx), succSpan.start * ppd, y(succIdx));
          const violated = succSpan.start < predSpan.end;
          const active = selected?.sourceId === depId && selected.targetId === row.id;
          const tone = violated ? "stroke-destructive" : active ? "stroke-primary" : "stroke-muted-foreground";
          const select = (opener: SVGPathElement) => onSelect({ sourceId: depId, targetId: row.id }, opener);
          return (
            <g key={`${depId}-${row.id}`} data-roadmap-link={`${depId}:${row.id}`} data-violated={violated || undefined}>
              <path d={line} fill="none" strokeWidth={active ? 2.5 : 1.5} strokeDasharray={violated ? "4 3" : undefined} className={tone} />
              <path d={head} fill="none" strokeWidth={active ? 2.5 : 1.5} className={tone} />
              {/* A wider invisible copy of the line, so the arrow can be hit and focused. */}
              {/* biome-ignore lint/a11y/useSemanticElements: an SVG path cannot be a <button> */}
              <path
                d={line}
                fill="none"
                strokeWidth="9"
                pointerEvents="stroke"
                className="cursor-pointer stroke-transparent outline-none focus-visible:stroke-ring/50"
                role="button"
                tabIndex={0}
                aria-pressed={active}
                aria-label={t(violated ? "linkViolatedLabel" : "linkLabel", { source: pred.keyLabel, target: row.keyLabel })}
                onClick={(event) => select(event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  select(event.currentTarget);
                }}
              />
            </g>
          );
        }),
      )}
      {draft && source && sourceLine !== undefined ? (
        <line
          data-roadmap-draft
          x1={(spanOf(source).end + 1) * ppd}
          y1={y(sourceLine)}
          x2={draft.x}
          y2={draft.y}
          strokeWidth="1.5"
          strokeDasharray="4 3"
          className="stroke-primary"
        />
      ) : null}
    </svg>
  );
}
