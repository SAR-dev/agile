/** Icon picked by keyword from a wiki template's name (shared by the space overview and the page editor). */
export type WikiTemplateIcon = "page" | "meeting" | "decision" | "roadmap";

export function wikiTemplateIcon(name: string): WikiTemplateIcon {
  const lower = name.toLowerCase();
  if (lower.includes("meeting") || lower.includes("retro")) return "meeting";
  if (lower.includes("decision")) return "decision";
  if (lower.includes("roadmap") || lower.includes("plan")) return "roadmap";
  return "page";
}
