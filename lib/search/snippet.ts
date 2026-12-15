/** Highlight segmentation for search snippets: pure text splitting, never HTML. */

export type SnippetPart = { text: string; highlight: boolean /** Start offset in the snippet (stable React key). */; offset: number };

/**
 * Split `snippet` into plain/highlighted parts for every occurrence of any
 * term (case-insensitive). Overlapping terms resolve longest-first at the
 * earliest position. The result is plain text parts — callers render them as
 * React children (never `dangerouslySetInnerHTML`), so snippet content can
 * never inject markup.
 */
export function snippetPartsOf(snippet: string, terms: readonly string[]): SnippetPart[] {
  const needles = [...new Set(terms.map((t) => t.trim().toLowerCase()).filter((t) => t.length > 0))].sort((a, b) => b.length - a.length);
  if (!snippet || needles.length === 0) return snippet ? [{ text: snippet, highlight: false, offset: 0 }] : [];
  const haystack = snippet.toLowerCase();
  const parts: SnippetPart[] = [];
  let cursor = 0;
  while (cursor < snippet.length) {
    let bestAt = -1;
    let bestLen = 0;
    for (const needle of needles) {
      const at = haystack.indexOf(needle, cursor);
      if (at >= 0 && (bestAt < 0 || at < bestAt || (at === bestAt && needle.length > bestLen))) {
        bestAt = at;
        bestLen = needle.length;
      }
    }
    if (bestAt < 0) {
      parts.push({ text: snippet.slice(cursor), highlight: false, offset: cursor });
      break;
    }
    if (bestAt > cursor) parts.push({ text: snippet.slice(cursor, bestAt), highlight: false, offset: cursor });
    parts.push({ text: snippet.slice(bestAt, bestAt + bestLen), highlight: true, offset: bestAt });
    cursor = bestAt + bestLen;
  }
  return parts;
}

/** Search terms worth highlighting: the query's free-text words plus the whole phrase. */
export function highlightTerms(queryText: string): string[] {
  const phrase = queryText.trim();
  if (!phrase) return [];
  return [...new Set([phrase, ...phrase.split(/\s+/).filter((w) => w.length >= 2)])];
}
