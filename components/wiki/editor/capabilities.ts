/**
 * What one editor surface can do. The host decides by passing capabilities in;
 * toolbars, menus and extensions read them through `featureEnabled` instead of
 * inferring availability from whichever callback happens to be wired.
 *
 * Three presets exist: `full` (wiki pages and templates, ticket descriptions,
 * the create-ticket dialog), `notes` (private notes: text and formatting only,
 * no uploads or embeds) and `comment` (the deliberately light comment editor).
 * A preset decides which content features a surface has at all; the
 * capabilities decide which of those the host can actually support.
 */

export type EditorPreset = "full" | "notes" | "comment";

/** Host-provided actions. A missing capability hides the control, it never blocks the schema. */
export type EditorCapability = "upload" | "searchTickets" | "searchMembers" | "searchPages" | "fetchLinkEmbed" | "ai";

export type EditorCapabilities = { preset: EditorPreset } & Record<EditorCapability, boolean>;

/** One control or block the editor can offer. */
export type EditorFeature =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "headings"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "quote"
  | "codeBlock"
  | "divider"
  | "link"
  | "table"
  | "panel"
  | "collapsible"
  | "highlight"
  | "alignment"
  | "image"
  | "video"
  | "audio"
  | "diagram"
  | "sketch"
  | "ticketChip"
  | "pageLink"
  | "macros"
  | "mention"
  | "emoji"
  | "slashMenu"
  | "bubbleMenu"
  | "linkEmbed"
  | "aiDraft";

/** Features each preset has by design. Everything not listed is absent from that surface. */
const FEATURES_BY_PRESET: Record<EditorPreset, readonly EditorFeature[]> = {
  full: [
    "bold",
    "italic",
    "underline",
    "strike",
    "code",
    "headings",
    "bulletList",
    "orderedList",
    "taskList",
    "quote",
    "codeBlock",
    "divider",
    "link",
    "table",
    "panel",
    "collapsible",
    "highlight",
    "alignment",
    "image",
    "video",
    "audio",
    "diagram",
    "sketch",
    "ticketChip",
    "pageLink",
    "macros",
    "mention",
    "emoji",
    "slashMenu",
    "bubbleMenu",
    "linkEmbed",
    "aiDraft",
  ],
  // Private notes: the wiki formatting set, without media, uploads, embeds or shared references.
  notes: [
    "bold",
    "italic",
    "underline",
    "strike",
    "code",
    "headings",
    "bulletList",
    "orderedList",
    "taskList",
    "quote",
    "codeBlock",
    "divider",
    "link",
    "table",
    "panel",
    "collapsible",
    "highlight",
    "alignment",
    "slashMenu",
    "bubbleMenu",
  ],
  // Comments stay scannable: no headings, tables, panels, task lists or media blocks.
  comment: [
    "bold",
    "italic",
    "strike",
    "code",
    "bulletList",
    "orderedList",
    "quote",
    "codeBlock",
    "link",
    "image",
    "ticketChip",
    "mention",
    "emoji",
    "bubbleMenu",
  ],
};

/** Features whose availability depends on a host capability, not only on the preset. */
const FEATURE_CAPABILITY: Partial<Record<EditorFeature, EditorCapability>> = {
  image: "upload",
  video: "upload",
  audio: "upload",
  diagram: "upload",
  sketch: "upload",
  ticketChip: "searchTickets",
  pageLink: "searchPages",
  mention: "searchMembers",
  linkEmbed: "fetchLinkEmbed",
  aiDraft: "ai",
};

/**
 * Fills in the capabilities a host did not state. Everything defaults to off:
 * an editor can only offer what it was explicitly given, so a new surface
 * cannot inherit upload or ticket search by accident.
 */
export function resolveCapabilities(input: Partial<EditorCapabilities> & { preset?: EditorPreset } = {}): EditorCapabilities {
  return {
    preset: input.preset ?? "full",
    upload: input.upload ?? false,
    searchTickets: input.searchTickets ?? false,
    searchMembers: input.searchMembers ?? false,
    searchPages: input.searchPages ?? false,
    fetchLinkEmbed: input.fetchLinkEmbed ?? false,
    ai: input.ai ?? false,
  };
}

/** True when the host offers `capability`. */
export function can(capabilities: EditorCapabilities, capability: EditorCapability): boolean {
  return capabilities[capability];
}

/**
 * The single answer to "is this feature available here": the preset must include
 * it, and the capability it needs (if any) must be on.
 */
export function featureEnabled(capabilities: EditorCapabilities, feature: EditorFeature): boolean {
  if (!FEATURES_BY_PRESET[capabilities.preset].includes(feature)) return false;
  const needed = FEATURE_CAPABILITY[feature];
  return needed ? can(capabilities, needed) : true;
}
