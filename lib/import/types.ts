/** Shared types for the Jira/Confluence importer. */

export type ImportSource = "jira" | "confluence";

export type ImportOptions = {
  source: ImportSource;
  /** Directory holding the staged export (see docs/jira-confluence-migration.md). */
  inputDir: string;
  /** Target workspace slug. */
  workspace: string;
  /** Plan only, write nothing. */
  dryRun: boolean;
  /** Create users that do not exist yet (otherwise they are reported). */
  createUsers: boolean;
  /** Email of the user that becomes the author for unmappable users. */
  fallbackUser?: string;
  /** Re-apply items whose source changed instead of skipping them. */
  update: boolean;
  /** Reconcile against the manifest after importing. */
  verify: boolean;
};

export type ImportWarning = {
  /** Stable code, e.g. `priority.unknown`, so tests and the report can filter. */
  code: string;
  message: string;
  /** Source item the warning belongs to (ticket key, page id, …). */
  item?: string;
};

export type ImportCounts = Record<string, number>;

export type ImportReport = {
  source: ImportSource;
  workspace: string;
  dryRun: boolean;
  startedAt: string;
  finishedAt?: string;
  counts: ImportCounts;
  warnings: ImportWarning[];
  errors: { item: string; message: string }[];
};

/** Anything that can be imported into a workspace read through its slug. */
export type ImportPlan = {
  counts: ImportCounts;
  warnings: ImportWarning[];
  /** Users the source mentions; matched against accounts at display time. */
  users: import("./users").SourceUser[];
};
