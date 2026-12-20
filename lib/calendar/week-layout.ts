/** Minutes in a day; a block never runs past it. */
export const MINUTES_PER_DAY = 24 * 60;

/** A block is drawn at least this tall so a 5-minute meeting stays readable and clickable. */
export const MIN_VISIBLE_MINUTES = 20;

export type TimedSpan = { startMinute: number; endMinute: number };

export type PositionedBlock<T extends TimedSpan> = {
  item: T;
  /** Zero-based column inside its cluster of overlapping blocks. */
  column: number;
  /** How many columns the cluster has, so the block's width is `1 / columns`. */
  columns: number;
};

/** The end a block is drawn to (its real end, or the minimum height from its start). */
export function visibleEnd(span: TimedSpan): number {
  return Math.min(MINUTES_PER_DAY, Math.max(span.endMinute, span.startMinute + MIN_VISIBLE_MINUTES));
}

/**
 * Outlook-style columns for one day: blocks that overlap in time are grouped into a cluster and spread side by
 * side; a block that overlaps nothing keeps the full width. Overlap is judged on the drawn (minimum-height) end.
 * Order: by start, longer first, then input order.
 */
export function layoutDayBlocks<T extends TimedSpan>(items: readonly T[]): PositionedBlock<T>[] {
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.startMinute - b.item.startMinute || visibleEnd(b.item) - visibleEnd(a.item) || a.index - b.index);

  const result: PositionedBlock<T>[] = [];
  let cluster: { item: T; column: number }[] = [];
  let columnEnds: number[] = [];
  let clusterEnd = -1;

  const flush = () => {
    for (const entry of cluster) result.push({ item: entry.item, column: entry.column, columns: columnEnds.length });
    cluster = [];
    columnEnds = [];
    clusterEnd = -1;
  };

  for (const { item } of sorted) {
    if (cluster.length > 0 && item.startMinute >= clusterEnd) flush();
    let column = columnEnds.findIndex((end) => end <= item.startMinute);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = visibleEnd(item);
    clusterEnd = Math.max(clusterEnd, visibleEnd(item));
    cluster.push({ item, column });
  }
  flush();
  return result;
}
