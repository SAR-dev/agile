export type TextSegment = { type: "text"; value: string } | { type: "link"; value: string; href: string };

// Stops at whitespace (including the ideographic space), angle brackets, quotes and Japanese punctuation.
const CANDIDATE = /(?<![A-Za-z0-9])https?:\/\/[^\s<>"'`、。「」『』（）【】]+/gi;
const TRAILING = new Set([".", ",", ":", ";", "!", "?"]);

/** Drops sentence punctuation and unmatched closing brackets from the end of a match. */
function trimEnd(url: string): string {
  let end = url.length;
  while (end > 0) {
    const last = url.charAt(end - 1);
    const open = last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : null;
    const head = url.slice(0, end);
    if (TRAILING.has(last) || (open && head.split(last).length > head.split(open).length)) end -= 1;
    else break;
  }
  return url.slice(0, end);
}

/** The URL to link to, or null unless it parses as `http` or `https`. */
function safeHref(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Splits plain post text into text and link segments, for rendering as React
 * nodes (never as HTML). Only `http` and `https` URLs become links.
 */
export function linkifyText(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let done = 0;
  for (const match of text.matchAll(CANDIDATE)) {
    const value = trimEnd(match[0]);
    const href = safeHref(value);
    if (!href) continue;
    if (match.index > done) segments.push({ type: "text", value: text.slice(done, match.index) });
    segments.push({ type: "link", value, href });
    done = match.index + value.length;
  }
  if (done < text.length) segments.push({ type: "text", value: text.slice(done) });
  return segments;
}
