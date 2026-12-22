"use client";

import * as React from "react";
import { renderMermaid } from "@/components/wiki/editor/code-blocks";
import { renderPlantUml } from "@/components/wiki/editor/plantuml";

const MERMAID_SOURCE = `flowchart LR
  A[Request] --> B[Backlog]
  B --> C[Sprint]
  C --> D[Report]`;

/** The rendered SVG keeps its aspect ratio but never exceeds the frame. */
const SVG_BOX = "min-h-24 max-h-64 overflow-hidden text-center [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-64 [&_svg]:max-w-full";

const PLANTUML_SOURCE = `@startuml
Alice -> Bob: Review the spec
Bob --> Alice: Approved
@enduml`;

/** Renders diagram source with the app's own engines; the code stays visible above it. */
/** One diagram rendered by the app's engine, with its source above it. */
export function RenderedDiagram({ kind, source }: { kind: "mermaid" | "plantuml"; source: string }) {
  const [svg, setSvg] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let stale = false;
    const render = kind === "mermaid" ? renderMermaid(source) : renderPlantUml(source);
    render
      .then((outcome) => {
        if (!stale) setSvg(outcome);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [kind, source]);

  return (
    <figure className="flex min-w-0 flex-1 flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <figcaption className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{kind}</figcaption>
      <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs leading-relaxed text-foreground">
        <code>{source}</code>
      </pre>
      {failed ? (
        <p className="text-xs text-destructive">!</p>
      ) : svg ? (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produced by the app's own renderers in strict mode
        <div className={SVG_BOX} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div aria-hidden="true" className="h-24 animate-pulse rounded-md bg-muted" />
      )}
    </figure>
  );
}

/** Mermaid and PlantUML, drawn from the same code a page stores. */
export function DiagramsDemo() {
  return (
    <div className="flex flex-col gap-3 md:flex-row">
      <RenderedDiagram kind="mermaid" source={MERMAID_SOURCE} />
      <RenderedDiagram kind="plantuml" source={PLANTUML_SOURCE} />
    </div>
  );
}
