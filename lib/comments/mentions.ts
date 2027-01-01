import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";

/** @name or @email, written after whitespace or common punctuation. */
const MENTION_TOKEN = /(?:^|[\s(),;:[\]{}<>"'“”])@([A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9._-]+)/g;

/** Resolve mention tokens strictly against active members of the given workspace. */
export async function parseMentions(bodyText: string, workspaceId: string): Promise<string[]> {
  const tokens = [...new Set([...bodyText.matchAll(MENTION_TOKEN)].map((match) => match[1] ?? "").filter(Boolean))];
  if (tokens.length === 0) return [];

  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        isNull(users.deactivatedAt),
        or(
          ...tokens.map((token) =>
            or(eq(sql`lower(${users.email})`, token.toLowerCase()), eq(sql`lower(${users.name})`, token.toLowerCase())),
          ),
        ),
      ),
    );

  const lowered = new Set(tokens.map((token) => token.toLowerCase()));
  const ids = new Set<string>();
  for (const row of rows) {
    if (lowered.has(row.email.toLowerCase()) || lowered.has(row.name.toLowerCase())) ids.add(row.id);
  }
  return [...ids];
}

/** Mentions present only in the new body are notified; only in the old body are removed. */
export function diffMentions(previous: string[], next: string[]): { added: string[]; removed: string[] } {
  const before = new Set(previous);
  const after = new Set(next);
  return {
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id)),
  };
}
