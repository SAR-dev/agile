/**
 * PlantUML rendering in the browser with the official JavaScript build
 * (@plantuml/core). Nothing is sent to a PlantUML server, so diagram text never
 * leaves the app.
 */
import { withDefaultStyle } from "./plantuml-style";

/** Longer sources are refused: layout runs on the main thread and would freeze the page. */
export const MAX_PLANTUML_CHARS = 20_000;

const ERROR_PICTURE = /From(\s|&#160;)textarea|Assumed(\s|&#160;)diagram(\s|&#160;)type/;

type Engine = typeof import("@plantuml/core");
type VizExports = { instance?: unknown };

let engine: Promise<Engine> | null = null;

/** The engine is several megabytes, so it is only fetched once a PlantUML block is on screen. */
function loadEngine(): Promise<Engine> {
  engine ??= (async () => {
    // Graphviz layout. As an ES module it sets a global `Viz`; a bundler that reads it
    // as CommonJS exports it instead, and then it has to be handed to the engine.
    const viz = (await import("@plantuml/core/viz-global.js")) as VizExports & { default?: VizExports };
    const exported = [viz, viz.default].find((candidate) => typeof candidate?.instance === "function");
    if (exported) (globalThis as { PLANTUML_VIZ?: unknown }).PLANTUML_VIZ = exported;
    // Registers the `!theme` definitions; the engine cannot fetch them from a bundle.
    await import("@plantuml/core/themes.js");
    return import("@plantuml/core");
  })().catch((error: unknown) => {
    engine = null; // A failed download must not stick until the next reload.
    throw error;
  });
  return engine;
}

/** Lines for the engine; bare diagram text is wrapped in @startuml/@enduml. */
export function plantUmlLines(source: string): string[] {
  const text = source.trim();
  const lines = text.split(/\r?\n/);
  return /^@start/m.test(text) ? lines : ["@startuml", ...lines, "@enduml"];
}

/**
 * Renders PlantUML source to an SVG data URL. It is shown through `<img>`, where
 * scripts, `javascript:` links and external references in the SVG are all inert.
 */
export async function renderPlantUml(source: string): Promise<string> {
  if (source.length > MAX_PLANTUML_CHARS) throw new Error("PlantUML source is too long");
  const { renderToString } = await loadEngine();
  const draw = (lines: string[]) =>
    new Promise<string>((resolve, reject) => {
      renderToString(lines, resolve, (message) => reject(new Error(message)));
    });
  const lines = plantUmlLines(source);
  const styled = withDefaultStyle(lines);
  let svg = await draw(styled);
  // A syntax error comes back as a picture that quotes the source and its line number.
  // Draw it again without our lines so both match what the author typed.
  if (styled.length !== lines.length && ERROR_PICTURE.test(svg)) svg = await draw(lines);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
