/** True when a keyboard event originated in a text-entry element (typing guard for global shortcuts). */
export function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** True when the event target is inside an editor surface (contenteditable ancestor, textarea or input). */
export function isEditorTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("[contenteditable='true'], textarea, input"));
}
