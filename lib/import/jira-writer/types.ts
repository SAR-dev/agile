import type { ImportWarning } from "@/lib/import/types";
import type { Ctx } from "@/lib/permissions/can";

export type WarnFn = (warning: ImportWarning) => void;

export type ImportContext = {
  /** The operator running the import (an owner of the workspace). */
  ctx: Ctx;
  workspace: { id: string; slug: string; name: string };
  update: boolean;
  fallbackUserEmail?: string;
  /** Create deactivated placeholder users for unknown authors (decision D2). */
  createUsers?: boolean;
};

export type ImportOutcome = {
  created: number;
  skipped: number;
  failed: number;
  warnings: ImportWarning[];
  counts: Record<string, number>;
};
