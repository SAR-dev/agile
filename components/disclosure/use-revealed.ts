"use client";

import * as React from "react";

/**
 * Which optional sections the person has asked to see this visit (Add menu choices).
 * Nothing is persisted: the set starts empty on every visit, as the plan's defaults require.
 */
export function useRevealed<T extends string = string>() {
  const [revealed, setRevealed] = React.useState<ReadonlySet<T>>(() => new Set<T>());
  const reveal = React.useCallback((id: T) => setRevealed((current) => (current.has(id) ? current : new Set(current).add(id))), []);
  const hide = React.useCallback(
    (id: T) =>
      setRevealed((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      }),
    [],
  );
  return React.useMemo(() => ({ revealed, reveal, hide, isRevealed: (id: T) => revealed.has(id) }), [revealed, reveal, hide]);
}
