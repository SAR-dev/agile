/**
 * Safari dispatches a keydown with keyCode 229 right after compositionend,
 * when an IME conversion is confirmed. Menus must not treat it as Enter.
 */
export function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}
