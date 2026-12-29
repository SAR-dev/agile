"use client";

import type { Editor } from "@tiptap/react";
import type { LucideIcon } from "lucide-react";

/** Highlight palette; the stored mark keeps the hex color. Shared by the bubble menu. */
export const HIGHLIGHT_COLORS = [
  { color: "#fef08a", label: "highlightYellow" },
  { color: "#bbf7d0", label: "highlightGreen" },
  { color: "#bfdbfe", label: "highlightBlue" },
  { color: "#fbcfe8", label: "highlightPink" },
  { color: "#fecaca", label: "highlightRed" },
] as const;

/** One insertable block, shared by the `+` floating menu and `/` commands. */
export type InsertCommand = {
  id: string;
  title: string;
  icon: LucideIcon;
  run: (editor: Editor) => void;
};
