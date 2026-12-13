/** True when a keyboard event originated in a text-entry element (typing guard for global shortcuts). */
export function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** True when the event target is inside an editor surface (contenteditable ancestor, textarea or input). */
export function isEditorTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("[contenteditable='true'], textarea, input"));
}

/** True when the event target sits inside an open dialog/alertdialog (modal guards for global shortcuts: ⌘K and Escape stay handled before this check). */
export function isInDialog(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('[role="dialog"], [role="alertdialog"]') !== null;
}
