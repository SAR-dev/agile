"use client";

import * as React from "react";

/**
 * A picker that answers with a value: opening it parks the resolver, and the caller
 * settles it with the picked value — or null when the picker is dismissed. The
 * editor's ticket and page pickers both work this way.
 */
export function usePicker<T>() {
  const resolver = React.useRef<((value: T | null) => void) | null>(null);
  const [open, setOpen] = React.useState(false);

  const pick = React.useCallback(
    () =>
      new Promise<T | null>((resolve) => {
        resolver.current = resolve;
        setOpen(true);
      }),
    [],
  );
  const settle = (value: T | null) => {
    resolver.current?.(value);
    resolver.current = null;
  };
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) settle(null);
  };

  return { open, pick, settle, onOpenChange };
}
