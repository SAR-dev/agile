"use client";

import { useEffect, useState } from "react";
import type { ResolvedTheme, Theme } from "../theme";

/**
 * Resolves the active theme for client widgets (toasts, diagrams, sketch canvas).
 * The initial value is always `light` to match SSR; `system` is resolved on
 * mount via matchMedia and tracked for live OS changes.
 */
export function useResolvedTheme(): ResolvedTheme {
  const [resolved, setResolved] = useState<ResolvedTheme>("light");
  useEffect(() => {
    const preference = document.documentElement.dataset.theme as Theme | undefined;
    if (preference !== "system") {
      setResolved(preference === "dark" ? "dark" : "light");
      return;
    }
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setResolved(query.matches ? "dark" : "light");
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return resolved;
}
