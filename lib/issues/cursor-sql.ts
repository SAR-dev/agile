import { type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * Millisecond-truncated timestamp for keyset paging. Cursors carry a JS Date
 * ISO string (millisecond precision) while `now()` defaults have microseconds,
 * so ordering and comparing the raw column skips rows that tie with the cursor
 * row within the same millisecond (e.g. everything created in one import
 * transaction). Both the ORDER BY and the cursor predicate use this instead.
 */
export function ms(column: PgColumn): SQL {
  return sql`date_trunc('milliseconds', ${column})`;
}
