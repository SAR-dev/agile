/**
 * Joins several status orders into one board order. The first list leads; a
 * status only a later list has goes right after the one that precedes it there.
 */
export function mergeStatusOrders(lists: readonly (readonly string[])[]): string[] {
  const merged: string[] = [];
  for (const list of lists) {
    let at = 0;
    for (const id of list) {
      const found = merged.indexOf(id);
      if (found === -1) merged.splice(at, 0, id);
      at = (found === -1 ? at : found) + 1;
    }
  }
  return merged;
}
