/**
 * Whether a keyboard Enter should submit a dialog. Ignores Enter that confirms
 * an IME (Japanese kanji) conversion, which browsers deliver with `isComposing`
 * or keyCode 229 even though the user has not pressed Enter to submit.
 */
export function isSubmitEnter(event: { key: string; nativeEvent?: { isComposing?: boolean }; keyCode?: number }): boolean {
  return event.key === "Enter" && !event.nativeEvent?.isComposing && event.keyCode !== 229;
}
