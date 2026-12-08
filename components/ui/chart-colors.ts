/**
 * Chart colors are CSS variables from globals.css, never raw hex.
 *
 * Kept out of `chart.tsx` on purpose: that file is `"use client"`, and a plain
 * value exported from a client module reaches a server component as a client
 * reference, not the value. Server pages that pick a series color must import
 * from here or the bars render with no fill (black).
 */
export const CHART_COLORS = {
  primary: "var(--primary)",
  progress: "var(--status-progress-bar)",
  done: "var(--status-done-bar)",
  todo: "var(--status-todo-bar)",
  high: "var(--priority-high)",
  medium: "var(--priority-medium)",
} as const;
