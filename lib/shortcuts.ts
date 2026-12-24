/** Shared client-side events for global shortcuts. */

/** Destinations reachable with a `G` chord (B10a): press `G`, then the letter. */
export type GoChord = "overview" | "board" | "tickets" | "wiki" | "home" | "dashboard" | "epics" | "sprints" | "roadmap" | "notifications";

const GO_CHORDS: Record<string, GoChord> = {
  o: "overview",
  b: "board",
  i: "tickets",
  w: "wiki",
  h: "home",
  d: "dashboard",
  e: "epics",
  s: "sprints",
  r: "roadmap",
  n: "notifications",
};

/** Maps the second key of a `G` chord to its destination; null for anything else. */
export function goChordForKey(key: string): GoChord | null {
  if (key.length !== 1) return null;
  return GO_CHORDS[key.toLowerCase()] ?? null;
}

const EDIT_REQUEST_EVENT = "agile:edit-request";
const OPEN_PALETTE_EVENT = "agile:open-palette";
const OPEN_CREATE_EVENT = "agile:open-create";

/** Ask the current page to enter edit mode (ticket description, and similar). */
/** The editor route for the current path, or null when the page has none. */
export function editPathFor(pathname: string | null | undefined): string | null {
  const path = pathname ?? "";
  if (/\/wiki\/[^/]+\/[^/]+$/.test(path) && !path.endsWith("/edit") && !path.endsWith("/settings")) return `${path}/edit`;
  return null;
}

export function requestEdit(): void {
  window.dispatchEvent(new Event(EDIT_REQUEST_EVENT));
}

/** Subscribe to edit requests; returns an unsubscribe function. */
export function onEditRequest(handler: () => void): () => void {
  window.addEventListener(EDIT_REQUEST_EVENT, handler);
  return () => window.removeEventListener(EDIT_REQUEST_EVENT, handler);
}

/** Open the command palette (top-bar search button). */
export function openPalette(): void {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

/** Subscribe to palette open requests; returns an unsubscribe function. */
export function onOpenPalette(handler: () => void): () => void {
  window.addEventListener(OPEN_PALETTE_EVENT, handler);
  return () => window.removeEventListener(OPEN_PALETTE_EVENT, handler);
}

/** Open the global create-ticket dialog (top-bar + Create button). */
export function openCreate(): void {
  window.dispatchEvent(new Event(OPEN_CREATE_EVENT));
}

/** Subscribe to create-dialog open requests; returns an unsubscribe function. */
export function onOpenCreate(handler: () => void): () => void {
  window.addEventListener(OPEN_CREATE_EVENT, handler);
  return () => window.removeEventListener(OPEN_CREATE_EVENT, handler);
}
