"use client";

import * as React from "react";
import type { StatusColor } from "@/lib/workspaces/status-colors";

type Category = "todo" | "doing" | "done";
type ColoredStatus = { name: string; category: Category; color: StatusColor; archived?: boolean };

const CATEGORY_COLOR: Record<Category, StatusColor> = { todo: "todo", doing: "progress", done: "done" };

/** Top-border, solid-fill and bar-with-text classes per colour. */
export const STATUS_BORDER: Record<StatusColor, string> = {
  todo: "border-status-todo-bar",
  progress: "border-status-progress-bar",
  done: "border-status-done-bar",
  amber: "border-status-amber-bar",
  red: "border-status-red-bar",
  purple: "border-status-purple-bar",
  pink: "border-status-pink-bar",
};
export const STATUS_FILL: Record<StatusColor, string> = {
  todo: "bg-status-todo-bar",
  progress: "bg-status-progress-bar",
  done: "bg-status-done-bar",
  amber: "bg-status-amber-bar",
  red: "bg-status-red-bar",
  purple: "bg-status-purple-bar",
  pink: "bg-status-pink-bar",
};
export const STATUS_TEXT: Record<StatusColor, string> = {
  todo: "text-status-todo-fg",
  progress: "text-status-progress-fg",
  done: "text-status-done-fg",
  amber: "text-status-amber-fg",
  red: "text-status-red-fg",
  purple: "text-status-purple-fg",
  pink: "text-status-pink-fg",
};

const key = (category: Category, name: string) => `${category}:${name}`;

const StatusColorsContext = React.createContext<ReadonlyMap<string, StatusColor>>(new Map());

/**
 * Makes the workspace's chosen status colours known to every status visual below it.
 * Looked up by category and name, which ticket views already carry.
 */
export function StatusColorsProvider({ statuses, children }: { statuses: ColoredStatus[]; children: React.ReactNode }) {
  const colors = React.useMemo(() => {
    // Active statuses go last so they win over an archived one of the same name.
    const ordered = [...statuses].sort((a, b) => Number(b.archived ?? false) - Number(a.archived ?? false));
    return new Map(ordered.map((status) => [key(status.category, status.name), status.color]));
  }, [statuses]);
  return <StatusColorsContext.Provider value={colors}>{children}</StatusColorsContext.Provider>;
}

/** Returns a lookup for lists; unknown statuses take their category's colour. */
export function useStatusColor() {
  const colors = React.useContext(StatusColorsContext);
  return (category: Category, name?: string): StatusColor =>
    (name === undefined ? undefined : colors.get(key(category, name))) ?? CATEGORY_COLOR[category];
}
