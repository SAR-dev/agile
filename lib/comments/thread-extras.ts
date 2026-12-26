import { sql } from "drizzle-orm";
import { db } from "@/db/index";

/** A comment as selected for the read model, joined to its author, closer and pinner. */
export type Row = {
  id: string;
  ticketId: string;
  authorId: string;
  parentCommentId: string | null;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  cursorAt: string;
  authorName: string;
  authorAvatarKey: string | null;
  resolvedAt: Date | null;
  resolverId: string | null;
  resolverName: string | null;
  pinnedAt: Date | null;
  pinnerId: string | null;
  pinnerName: string | null;
};

/** `at` is a fixed-width UTC instant, so string order is chronological order. */
export function byAscending(a: Row, b: Row): number {
  return a.cursorAt.localeCompare(b.cursorAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const REPLIES_PREVIEW = 2;

/** `db.execute` hands back pg's raw text for timestamptz, so all instants are ISO strings. */
type ThreadExtraRow = {
  root_id: string;
  reply_count: number;
  reply_id: string | null;
  reply_ticket_id: string | null;
  reply_author_id: string | null;
  reply_body_text: string | null;
  reply_body_json: Record<string, unknown> | null;
  reply_edited_at: string | null;
  reply_deleted_at: string | null;
  reply_created_at: string | null;
  reply_cursor_at: string | null;
  reply_author_name: string | null;
  reply_author_avatar_key: string | null;
};

export type ThreadExtra = { count: number; previews: Row[]; loaded: Row[] };

/** Fixed-width UTC instant used by cursor_at and the other raw timestamp columns. */
const RAW_AT = `YYYY-MM-DD"T"HH24:MI:SS.US"Z"`;

function previewFrom(row: ThreadExtraRow): Row | null {
  if (!row.reply_id || !row.reply_ticket_id || !row.reply_author_id || !row.reply_created_at || !row.reply_cursor_at) return null;
  return {
    id: row.reply_id,
    ticketId: row.reply_ticket_id,
    authorId: row.reply_author_id,
    parentCommentId: row.root_id,
    bodyText: row.reply_body_text ?? "",
    bodyJson: row.reply_body_json ?? {},
    editedAt: row.reply_edited_at ? new Date(row.reply_edited_at) : null,
    deletedAt: row.reply_deleted_at ? new Date(row.reply_deleted_at) : null,
    createdAt: new Date(row.reply_created_at),
    cursorAt: row.reply_cursor_at,
    authorName: row.reply_author_name ?? "",
    authorAvatarKey: row.reply_author_avatar_key,
    // Only roots can be closed or pinned.
    resolvedAt: null,
    resolverId: null,
    resolverName: null,
    pinnedAt: null,
    pinnerId: null,
    pinnerName: null,
  };
}

/**
 * One round trip for every thread's reply count and latest `REPLIES_PREVIEW`
 * replies. LATERAL + the (parent, created_at, id) index keeps this bounded to
 * 2 rows per root even for a mega-thread; a window function over all replies
 * would scan the whole thread on every page.
 */
export async function threadExtras(rootIds: string[]): Promise<Map<string, ThreadExtra>> {
  const extras = new Map<string, ThreadExtra>(rootIds.map((id) => [id, { count: 0, previews: [], loaded: [] }]));
  if (rootIds.length === 0) return extras;
  const values = sql.join(
    rootIds.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );
  const result = await db.execute<ThreadExtraRow>(sql`
    with roots(id) as (values ${values})
    select r.id as root_id, cnt.reply_count,
           p.id as reply_id, p.ticket_id as reply_ticket_id, p.author_id as reply_author_id,
           p.body_text as reply_body_text, p.body_json as reply_body_json,
           to_char(p.edited_at at time zone 'UTC', ${RAW_AT}) as reply_edited_at,
           to_char(p.deleted_at at time zone 'UTC', ${RAW_AT}) as reply_deleted_at,
           to_char(p.created_at at time zone 'UTC', ${RAW_AT}) as reply_created_at,
           to_char(p.created_at at time zone 'UTC', ${RAW_AT}) as reply_cursor_at,
           u.name as reply_author_name, u.avatar_key as reply_author_avatar_key
    from roots r
    cross join lateral (select count(*)::int as reply_count from comments x where x.parent_comment_id = r.id) cnt
    left join lateral (
      select c.* from comments c
      where c.parent_comment_id = r.id
      order by c.created_at desc, c.id desc
      limit ${REPLIES_PREVIEW}
    ) p on true
    left join users u on u.id = p.author_id
  `);
  for (const row of result.rows) {
    const extra = extras.get(row.root_id);
    if (!extra) continue;
    extra.count = row.reply_count;
    const preview = previewFrom(row);
    if (preview) extra.previews.push(preview);
  }
  for (const extra of extras.values()) {
    extra.previews.sort(byAscending);
    extra.loaded = [...extra.previews];
  }
  return extras;
}
