"use client";

import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";
import { RICH } from "./highlight";
import { usePrefersReducedMotion } from "./motion";

type NodeId = "browser" | "proxy" | "app" | "db" | "storage" | "worker" | "smtp" | "ai";
type EdgeId =
  | "browser-proxy"
  | "proxy-app"
  | "proxy-storage"
  | "app-db"
  | "app-storage"
  | "worker-db"
  | "worker-storage"
  | "worker-smtp"
  | "app-ai";

type Node = { id: NodeId; x: number; y: number; w: number; h: number; dashed?: boolean };
type Edge = { id: EdgeId; from: NodeId; to: NodeId; label?: string; dashed?: boolean };

/** Fixed layout in the SVG's own coordinates (viewBox 0 0 820 380). */
const NODES: Node[] = [
  { id: "browser", x: 20, y: 168, w: 130, h: 44 },
  { id: "proxy", x: 200, y: 168, w: 130, h: 44 },
  { id: "app", x: 380, y: 60, w: 150, h: 44 },
  { id: "db", x: 600, y: 20, w: 190, h: 44 },
  { id: "storage", x: 600, y: 120, w: 190, h: 44 },
  { id: "worker", x: 380, y: 220, w: 150, h: 44 },
  { id: "smtp", x: 600, y: 280, w: 190, h: 44 },
  { id: "ai", x: 380, y: 330, w: 150, h: 40, dashed: true },
];

const EDGES: Edge[] = [
  { id: "browser-proxy", from: "browser", to: "proxy" },
  { id: "proxy-app", from: "proxy", to: "app", label: "pages" },
  { id: "proxy-storage", from: "proxy", to: "storage", label: "files" },
  { id: "app-db", from: "app", to: "db" },
  { id: "app-storage", from: "app", to: "storage" },
  { id: "worker-db", from: "worker", to: "db", label: "jobs" },
  { id: "worker-storage", from: "worker", to: "storage" },
  { id: "worker-smtp", from: "worker", to: "smtp", label: "email" },
  { id: "app-ai", from: "app", to: "ai", dashed: true },
];

/** The three paths the switcher lights up; nodes and edges are listed in travel order. */
const PATHS: { id: string; nodes: NodeId[]; edges: EdgeId[] }[] = [
  { id: "page", nodes: ["browser", "proxy", "app", "db"], edges: ["browser-proxy", "proxy-app", "app-db"] },
  { id: "upload", nodes: ["browser", "proxy", "storage"], edges: ["browser-proxy", "proxy-storage"] },
  { id: "email", nodes: ["app", "db", "worker", "smtp"], edges: ["app-db", "worker-db", "worker-smtp"] },
];

const nodeById = (id: NodeId) => NODES.find((node) => node.id === id) as Node;
const center = (node: Node) => ({ x: node.x + node.w / 2, y: node.y + node.h / 2 });

/** Where an edge leaves and enters its two boxes (right/left sides, or bottom/top for vertical runs). */
function edgePoints(edge: Edge) {
  const from = nodeById(edge.from);
  const to = nodeById(edge.to);
  const horizontal = Math.abs(from.y - to.y) < 30;
  if (horizontal) {
    const right = from.x < to.x;
    return {
      x1: right ? from.x + from.w : from.x,
      y1: from.y + from.h / 2,
      x2: right ? to.x : to.x + to.w,
      y2: to.y + to.h / 2,
    };
  }
  const below = from.y < to.y;
  return {
    x1: from.x + from.w / 2,
    y1: below ? from.y + from.h : from.y,
    x2: to.x + to.w / 2,
    y2: below ? to.y : to.y + to.h,
  };
}

/**
 * The deployment in one picture (docs/architecture.md): the operator's HTTPS
 * proxy is the public entry point, the app and worker share Postgres and the object store,
 * and email leaves through SMTP. The switcher lights up one path at a time and
 * a dot travels along it; on phones the same picture is a stacked list.
 */
export function ArchitectureDiagram() {
  const t = useTranslations("landing");
  const reduced = usePrefersReducedMotion();
  const [pathId, setPathId] = React.useState(PATHS[0]?.id ?? "page");
  const activePath = PATHS.find((path) => path.id === pathId) ?? PATHS[0];

  const dots = activePath
    ? [
        nodeById(activePath.nodes[0] as NodeId),
        ...activePath.edges.map((edgeId) => {
          const edge = EDGES.find((entry) => entry.id === edgeId) as Edge;
          return nodeById(edge.to);
        }),
      ].map(center)
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        {PATHS.map((path) => (
          <button
            key={path.id}
            type="button"
            aria-pressed={path.id === pathId}
            onClick={() => setPathId(path.id)}
            className={cn(
              "rounded-full border border-border px-3 py-1 text-xs font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
              path.id === pathId && "border-primary bg-primary-subtle text-primary-strong",
            )}
          >
            {t(`architectureDiagram.paths.${path.id}.label`)}
          </button>
        ))}
      </div>

      {/* Wide: the drawn diagram. */}
      <div className="hidden rounded-lg border border-border bg-card p-3 md:block">
        <svg viewBox="0 0 820 380" role="img" aria-label={t("architectureDiagram.ariaLabel")} className="h-auto w-full">
          {EDGES.map((edge) => {
            const { x1, y1, x2, y2 } = edgePoints(edge);
            const lit = activePath?.edges.includes(edge.id) ?? false;
            return (
              <g key={edge.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={lit ? "var(--primary)" : "var(--border)"}
                  strokeWidth={lit ? 2 : 1.5}
                  strokeDasharray={edge.dashed ? "4 4" : undefined}
                  markerEnd={lit ? "url(#arrow-lit)" : "url(#arrow)"}
                />
              </g>
            );
          })}
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--border)" />
            </marker>
            <marker id="arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--primary)" />
            </marker>
          </defs>
          {NODES.map((node) => {
            const lit = activePath?.nodes.includes(node.id) ?? false;
            return (
              <g key={node.id}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height={node.h}
                  rx={8}
                  fill={lit ? "var(--primary-subtle)" : "var(--card)"}
                  stroke={lit ? "var(--primary)" : "var(--border)"}
                  strokeWidth={lit ? 2 : 1.5}
                  strokeDasharray={node.dashed ? "4 4" : undefined}
                />
                <text
                  x={node.x + node.w / 2}
                  y={node.y + node.h / 2 + 4}
                  textAnchor="middle"
                  fontSize={13}
                  fill={lit ? "var(--primary-strong)" : "var(--foreground)"}
                >
                  {t(`architectureDiagram.nodes.${node.id}`)}
                </text>
              </g>
            );
          })}
          {dots.length > 1 && !reduced ? (
            <motion.circle
              key={pathId}
              r={5}
              fill="var(--primary)"
              initial={{ cx: dots[0]?.x ?? 0, cy: dots[0]?.y ?? 0 }}
              animate={{ cx: dots.map((dot) => dot.x), cy: dots.map((dot) => dot.y) }}
              transition={{ duration: 2.4, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
            />
          ) : null}
        </svg>
      </div>

      {/* Phones: the same picture as a stacked list. */}
      <ol className="flex flex-col rounded-lg border border-border bg-card p-2 md:hidden">
        {activePath?.nodes.map((id, index) => (
          <li key={id} className="flex items-center gap-2 border-b border-border/50 py-1.5 text-sm last:border-0">
            <span aria-hidden="true" className="w-5 text-center text-xs text-muted-foreground">
              {index + 1}
            </span>
            <span className="font-medium">{t(`architectureDiagram.nodes.${id}`)}</span>
          </li>
        ))}
      </ol>

      <p className="text-sm text-muted-foreground">{t.rich(`architectureDiagram.paths.${pathId}.caption`, RICH)}</p>
    </div>
  );
}
