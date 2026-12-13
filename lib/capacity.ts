/** Capacity and checklist-progress rollups for board/planning surfaces. Pure helpers, unit-tested directly. */

export interface CapacityState {
  percent: number;
  over: boolean;
  hasVelocity: boolean;
}

/** Committed points vs. the recent velocity average; over capacity when committed exceeds it. */
export function capacityState(committed: number, velocity: number): CapacityState {
  const hasVelocity = velocity > 0;
  return {
    percent: hasVelocity ? Math.min(100, Math.round((Math.max(0, committed) / velocity) * 100)) : 0,
    over: hasVelocity && committed > velocity,
    hasVelocity,
  };
}

/** Checklist rollup used by cards and lists. */
export function checklistProgress(items: readonly { done: boolean }[]): { done: number; total: number; percent: number } {
  const done = items.filter((item) => item.done).length;
  const total = items.length;
  return { done, total, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
}
