const LINE_BREAKS = /[\r\n\u2028\u2029]+/g;

/** Replaces each run of line breaks with one space, for text that is shown on one line. */
export function toSingleLine(text: string): string {
  return text.replace(LINE_BREAKS, " ");
}

export function isSingleLine(text: string): boolean {
  return toSingleLine(text) === text;
}
