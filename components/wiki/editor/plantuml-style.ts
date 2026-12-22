/**
 * The default look of PlantUML diagrams: the Warm Paper neutrals, read from the
 * CSS tokens at render time. Authors can override it with their own `<style>` or
 * `skinparam`, which come later in the source, or replace it with `!theme`.
 */

/** Diagram kinds that understand `<style>`; others (salt, ditaa, dot) are left untouched. */
const STYLEABLE = /^@start(uml|mindmap|wbs|gantt|json|yaml)\b/;

/** The `<style>` lines for the current tokens, or none when a token is missing. */
function styleLines(tokens: CSSStyleDeclaration): string[] {
  const read = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  const [card, text, line, edge, fill, noteBg, noteLine] = [
    "card",
    "foreground",
    "muted-foreground",
    "input",
    "muted",
    "panel-note-bg",
    "panel-note-border",
  ].map(read);
  if (![card, text, line, edge, fill, noteBg, noteLine].every(Boolean)) return [];
  // `document` comes after `root` so the page behind the boxes stays the card colour.
  return `<style>
root {
  FontColor ${text}
  LineColor ${line}
  BackgroundColor ${fill}
  Shadowing 0
  RoundCorner 8
}
document {
  BackgroundColor ${card}
}
element {
  LineColor ${edge}
}
arrow {
  LineColor ${line}
}
activityDiagram {
  circle {
    BackgroundColor ${text}
    LineColor ${text}
  }
}
note {
  BackgroundColor ${noteBg}
  LineColor ${noteLine}
}
</style>`.split("\n");
}

/** Adds the default style right after the `@start` line, unless the author picked a theme. */
export function withDefaultStyle(lines: string[]): string[] {
  const start = lines.findIndex((l) => STYLEABLE.test(l.trim()));
  if (start < 0 || lines.some((l) => /^\s*!theme\b/.test(l))) return lines;
  const style = styleLines(getComputedStyle(document.documentElement));
  return [...lines.slice(0, start + 1), ...style, ...lines.slice(start + 1)];
}
