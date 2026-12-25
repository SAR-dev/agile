import { type SQL, sql } from "drizzle-orm";
import { tickets as I } from "@/db/schema/tickets";

const KEY = /^([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,9})$/;

/**
 * Matches a full ticket key (`ENG-42`) through `(project key, number)`. Matching
 * the concatenated key would need a join column inside the text search OR, which
 * stops PostgreSQL from combining the GIN indexes.
 */
export function ticketKeyMatchSql(term: string): SQL | undefined {
  const match = KEY.exec(term.trim());
  if (!match) return undefined;
  const [, projectKey = "", number = ""] = match;
  return sql`${I.id} = any(array(select kt.id from "tickets" kt join "projects" kp on kp.id = kt.project_id where kp.key = ${projectKey.toUpperCase()} and kt.number = ${Number(number)}))`;
}
