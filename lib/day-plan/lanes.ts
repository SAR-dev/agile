/** Lane layout for the team timeline: blocks are never drawn on top of each other. */

/** The narrowest a block is drawn, in minutes of the axis; lanes are packed by drawn size. */
export const MIN_BLOCK_MINUTES = 10;
/** Lanes shown per person before the rest folds behind "+N more". */
export const VISIBLE_LANES = 3;

type Block = { id: string; startMinute: number; endMinute: number; running: boolean };

/** Where a block is drawn: at least the minimum width, and never past midnight. */
export function drawnSpan(block: { startMinute: number; endMinute: number }): { start: number; end: number } {
  const start = Math.min(block.startMinute, 1440 - MIN_BLOCK_MINUTES);
  return { start, end: Math.max(block.endMinute, start + MIN_BLOCK_MINUTES) };
}

function firstFit(blocks: Block[]): Map<string, number> {
  const lanes: { start: number; end: number }[][] = [];
  const out = new Map<string, number>();
  for (const block of blocks) {
    const span = drawnSpan(block);
    let lane = lanes.findIndex((taken) => taken.every((other) => other.end <= span.start || other.start >= span.end));
    if (lane === -1) lane = lanes.push([]) - 1;
    lanes[lane]?.push(span);
    out.set(block.id, lane);
  }
  return out;
}

/**
 * Lane per block. By start time when everything fits the visible lanes (the
 * shortest row); otherwise running timers, then longer blocks, are placed first
 * so they are the ones that stay visible.
 */
export function assignLanes(blocks: Block[]): Map<string, number> {
  const byStart = firstFit([...blocks].sort((a, b) => drawnSpan(a).start - drawnSpan(b).start));
  if ([...byStart.values()].every((lane) => lane < VISIBLE_LANES)) return byStart;
  const length = (block: Block) => block.endMinute - block.startMinute;
  return firstFit(
    [...blocks].sort((a, b) => Number(b.running) - Number(a.running) || length(b) - length(a) || a.startMinute - b.startMinute),
  );
}
