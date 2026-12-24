/**
 * Pure helpers for the diagrams.net embed postMessage protocol
 * (`embed=1&proto=json`). Kept dependency-free and DOM-free so the message
 * shapes, origin checks and export validation are unit-testable without a
 * browser. The frame component (components/tickets/diagram-editor-frame.tsx)
 * owns the actual iframe and listener.
 *
 * Protocol (editor -> parent): {event:"init"} once ready, then after a
 * load {event:"load"}; {event:"save"|"autosave", xml} whenever the diagram
 * is saved/autosaved; {event:"export", data, xml?, format?} in reply to an
 * export request; {event:"exit"} when the editor UI closes. With
 * `proto=json` the payload is a JSON string; plain objects are accepted too.
 * Parent -> editor: {action:"load", xml, autosave:1}, {action:"save"},
 * {action:"export", format:"svg", xml?}.
 */

/** Hard cap on an export payload (chars) before it is even inspected. */
export const MAX_DIAGRAM_EXPORT_CHARS = 8_000_000;
/** Hard cap on diagram XML loaded back into the editor (chars). */
export const MAX_DIAGRAM_XML_CHARS = 8_000_000;

export type DiagramEditorMessage =
  | { event: "init" }
  | { event: "load" }
  | { event: "save"; xml: string }
  | { event: "autosave"; xml: string }
  | { event: "export"; data: string; xml?: string; format?: string }
  | { event: "exit" };

export type DiagramExport = { kind: "svg"; text: string } | { kind: "png"; dataUrl: string };

/** Origin (`scheme://host[:port]`) of a URL string, or null when unparsable. */
export function originOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** True only for an exact origin match — the one check every message needs. */
export function isDiagramsOrigin(origin: string, expectedOrigin: string | null): boolean {
  return expectedOrigin !== null && origin === expectedOrigin;
}

/**
 * Embed-mode URL for the configured diagrams origin. Preserves any path the
 * operator configured (self-hosted sidecars may live under a sub-path) and
 * appends the embed parameters only when absent.
 */
export function embedUrlFor(baseUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return null;
  }
  const params: Record<string, string> = {
    embed: "1",
    proto: "json",
    ui: "atlas",
    spin: "1",
    modified: "unsavedChanges",
  };
  for (const [key, value] of Object.entries(params)) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, value);
  }
  return url.toString();
}

export function parseDiagramMessage(data: unknown): DiagramEditorMessage | null {
  let value: unknown = data;
  if (typeof data === "string") {
    if (data.length > MAX_DIAGRAM_EXPORT_CHARS) return null;
    try {
      value = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const msg = value as Record<string, unknown>;
  switch (msg.event) {
    case "init":
      return { event: "init" };
    case "load":
      return { event: "load" };
    case "exit":
      return { event: "exit" };
    case "save":
    case "autosave":
      return typeof msg.xml === "string" && msg.xml.length <= MAX_DIAGRAM_XML_CHARS ? { event: msg.event, xml: msg.xml } : null;
    case "export":
      if (typeof msg.data !== "string" || msg.data.length === 0 || msg.data.length > MAX_DIAGRAM_EXPORT_CHARS) return null;
      return {
        event: "export",
        data: msg.data,
        ...(typeof msg.xml === "string" ? { xml: msg.xml } : {}),
        ...(typeof msg.format === "string" ? { format: msg.format } : {}),
      };
    default:
      return null;
  }
}

export type DiagramLoadMessage = { action: "load"; xml?: string; autosave: 1 };
export type DiagramSaveMessage = { action: "save" };
export type DiagramExportMessage = { action: "export"; format: "svg" | "png"; xml?: string };

export function loadMessage(xml?: string | null): DiagramLoadMessage {
  // The embed editor stays on its spinner until it receives load, so a blank
  // diagram sends it without xml.
  return xml ? { action: "load", xml, autosave: 1 } : { action: "load", autosave: 1 };
}

export function saveMessage(): DiagramSaveMessage {
  return { action: "save" };
}

export function exportMessage(format: "svg" | "png", xml?: string | null): DiagramExportMessage {
  return xml ? { action: "export", format, xml } : { action: "export", format };
}

/**
 * Validate an export payload without ever treating it as markup: accepts an
 * SVG document string (optionally XML prolog / base64 data URI) or a PNG
 * data URI, bounded in size. Anything else is rejected. Callers render the
 * result only through <img>/file bytes, never innerHTML.
 */
export function validateDiagramExport(data: string): DiagramExport | null {
  if (typeof data !== "string" || data.length === 0 || data.length > MAX_DIAGRAM_EXPORT_CHARS) return null;
  const trimmed = data.trim();
  if (trimmed.startsWith("data:image/png;base64,")) {
    return { kind: "png", dataUrl: trimmed };
  }
  let svg = trimmed;
  if (svg.startsWith("data:image/svg+xml;base64,")) {
    try {
      svg = atob(svg.slice("data:image/svg+xml;base64,".length)).trim();
    } catch {
      return null;
    }
  } else if (svg.startsWith("data:image/svg+xml;")) {
    try {
      svg = decodeURIComponent(svg.slice("data:image/svg+xml,".length)).trim();
    } catch {
      svg = svg.slice(svg.indexOf(",") + 1).trim();
    }
  }
  const withoutProlog = svg.replace(/^(<\?xml[\s\S]*?\?>|<!DOCTYPE[^>]*>)\s*/i, "");
  if (!/^<svg[\s>]/i.test(withoutProlog)) return null;
  return { kind: "svg", text: svg };
}

/** Decode a validated PNG data URI to bytes (bounded by the char cap above). */
export function pngBytesFromDataUrl(dataUrl: string): Uint8Array<ArrayBuffer> | null {
  const prefix = "data:image/png;base64,";
  if (!dataUrl.startsWith(prefix)) return null;
  try {
    const binary = atob(dataUrl.slice(prefix.length));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
