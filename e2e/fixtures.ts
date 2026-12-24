import { randomBytes } from "node:crypto";
import { authenticator } from "otplib";
import { Client } from "pg";
import { encryptAiKey } from "../lib/ai/secret";
import { codeHash, encryptSecret, newToken, randomRecoveryCode, recoveryHash, sha256Hex } from "../lib/auth/crypto";
import { newSessionValues } from "../lib/auth/session";
import { now } from "../lib/time";
import { TEST_DATABASE_URL } from "./db-guard";

type Db = Client;

async function withDb<T>(work: (client: Db) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Insert a deterministic login code (defaults to a valid, unused code). */
export async function insertLoginCode(
  email: string,
  options: { code?: string; expiresInMinutes?: number; ageMinutes?: number; attempts?: number } = {},
): Promise<string> {
  const code = options.code ?? "424242";
  const token = newToken();
  return withDb(async (client) => {
    await client.query("DELETE FROM login_codes WHERE email = $1", [email]);
    await client.query(
      `INSERT INTO login_codes (email, code_hash, token_hash, expires_at, created_at, attempts)
       VALUES ($1, $2, $3, now() + ($4 * interval '1 minute'), now() - ($5 * interval '1 minute'), $6)`,
      [email, codeHash(email, code), sha256Hex(token), options.expiresInMinutes ?? 10, options.ageMinutes ?? 0, options.attempts ?? 0],
    );
    return token;
  });
}

/** Insert a magic-link code with a known raw token. */
export async function insertMagicToken(email: string, options: { expire?: boolean } = {}): Promise<string> {
  const token = newToken();
  await withDb(async (client) => {
    await client.query("DELETE FROM login_codes WHERE email = $1", [email]);
    await client.query(
      `INSERT INTO login_codes (email, code_hash, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, now() + CASE WHEN $4 THEN interval '-1 minute' ELSE interval '10 minutes' END, now())`,
      [email, codeHash(email, "000000"), sha256Hex(token), options.expire ?? false],
    );
  });
  return token;
}

export type InviteOptions = {
  token?: string;
  expiresInDays?: number;
  revoked?: boolean;
  accepted?: boolean;
  role?: "owner" | "member";
  email?: string;
};

/** Clear today's invite rows so the 20-per-workspace daily cap cannot leak between specs. */
export async function clearInvites(slug: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("DELETE FROM invites WHERE workspace_id = (SELECT id FROM workspaces WHERE slug = $1 LIMIT 1)", [slug]);
  });
}

/** Insert an invite with a known link; expiresAt/revokedAt can simulate bad links. */
export async function insertInvite(slug: string, options: InviteOptions = {}): Promise<string> {
  const token = options.token ?? newToken();
  const email = options.email ?? `invited-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.test`;
  await withDb(async (client) => {
    const inviter = await client.query<{ id: string }>("SELECT id FROM users WHERE email = 'owner@example.test' LIMIT 1");
    const workspace = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = $1 LIMIT 1", [slug]);
    const invitedBy = inviter.rows[0]?.id;
    const workspaceId = workspace.rows[0]?.id;
    if (!invitedBy || !workspaceId) throw new Error(`Cannot create invite fixture for ${slug}`);
    // A previous run leaves its invite active (its accept is meant to fail), and the
    // table allows only one active invite per email: clear the way first.
    await client.query(
      `UPDATE invites SET revoked_at = now()
       WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
      [workspaceId, email],
    );
    await client.query(
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at, accepted_at, revoked_at)
       VALUES ($1, $2, $3, $4, $5, now() + ($6 * interval '1 day'), $7, $8)`,
      [
        workspaceId,
        email,
        options.role ?? "member",
        sha256Hex(token),
        invitedBy,
        options.expiresInDays ?? 7,
        options.accepted ? new Date() : null,
        options.revoked ? new Date() : null,
      ],
    );
  });
  return token;
}

/** A user with no system role and a workspace membership. */
export async function createPlainUser(email: string, name: string, slug = "demo"): Promise<void> {
  await addMember(email, name, slug);
  await withDb(async (client) => {
    await client.query("UPDATE users SET system_role = 'user', totp_enabled = false WHERE email = $1", [email]);
  });
}

/** Add a plain user to a workspace, for member/outsider browser contexts. */
export async function addMember(email: string, name: string, slug: string, role: "owner" | "member" = "member"): Promise<void> {
  await withDb(async (client) => {
    await client.query("INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING", [email, name]);
    await client.query("INSERT INTO user_settings (user_id) SELECT id FROM users WHERE email = $1 ON CONFLICT DO NOTHING", [email]);
    await client.query(
      `INSERT INTO memberships (workspace_id, user_id, role, joined_at)
       SELECT w.id, u.id, $3, now() FROM workspaces w JOIN users u ON u.email = $1 WHERE w.slug = $2
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [email, slug, role],
    );
  });
}

/** List a user on a project (DEMO is restricted: unlisted members see no ticket notifications). */
export async function addProjectMember(email: string, projectKey = "DEMO", role: "lead" | "member" | "viewer" = "member"): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO project_members (project_id, user_id, role)
       SELECT p.id, u.id, $3 FROM projects p JOIN users u ON u.email = $1 WHERE p.key = $2
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [email, projectKey, role],
    );
  });
}

/** Remove a DEMO project listing added by a spec (restores the unrestricted seeded state). */
export async function deleteProjectMember(email: string, projectKey = "DEMO"): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      "DELETE FROM project_members WHERE user_id = (SELECT id FROM users WHERE email = $1) AND project_id = (SELECT id FROM projects WHERE key = $2)",
      [email, projectKey],
    );
  });
}

/**
 * Seed an API token owned by a user (tokens are workspace-owner managed in
 * the UI, so a plain member cannot mint one through the browser). Mirrors
 * mintToken in lib/api/tokens.ts; returns the plaintext shown once.
 */
export async function createApiTokenForUser(
  email: string,
  name: string,
  scopes: ("read" | "write")[] = ["read", "write"],
  slug = "demo",
): Promise<string> {
  const plain = `agt_${randomBytes(32).toString("base64url")}`;
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO api_tokens (workspace_id, name, token_hash, token_prefix, scopes, created_by)
       SELECT w.id, $2, $3, $4, $5, u.id FROM workspaces w JOIN users u ON u.email = $1
       WHERE w.slug = $6`,
      [email, name, sha256Hex(plain), plain.slice(0, 12), scopes, slug],
    );
  });
  return plain;
}

/** Set a user's notification timezone (digest-hour seeding). */
export async function setUserTimezone(email: string, timezone: string): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO user_settings (user_id, timezone) SELECT id, $2 FROM users WHERE email = $1
       ON CONFLICT (user_id) DO UPDATE SET timezone = EXCLUDED.timezone`,
      [email, timezone],
    );
  });
}

/** Enable 2FA for a regular user without going through their browser session. */
export async function enableTotpForUser(email: string): Promise<string> {
  const secret = authenticator.generateSecret();
  await withDb(async (client) => {
    const user = await client.query<{ id: string }>("SELECT id FROM users WHERE email = $1 LIMIT 1", [email]);
    const id = user.rows[0]?.id;
    if (!id) throw new Error(`No user ${email}`);
    await client.query("UPDATE users SET totp_secret_enc = $1, totp_enabled = true, totp_last_used_step = NULL WHERE id = $2", [
      encryptSecret(secret),
      id,
    ]);
    await client.query("DELETE FROM recovery_codes WHERE user_id = $1", [id]);
    for (let i = 0; i < 10; i += 1) {
      const code = randomRecoveryCode();
      await client.query("INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)", [id, recoveryHash(id, code)]);
    }
  });
  return secret;
}

/** Name of the sprint an ticket currently belongs to, read from the database. */
export async function sprintNameForTicket(key: string): Promise<string | null> {
  return withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    const rows = await client.query<{ name: string | null }>(
      `select s.name from tickets i
       join projects p on p.id = i.project_id
       left join sprints s on s.id = i.sprint_id
       where p.key = $1 and i.number = $2`,
      [projectKey, Number(number)],
    );
    return rows.rows[0]?.name ?? null;
  });
}

/** Assign an ticket to a user by email (deterministic stand-in for the assignee picker). */
export async function assignTicket(key: string, email: string): Promise<void> {
  await withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    await client.query(
      `update tickets i set assignee_id = u.id from users u
       where i.project_id = (select id from projects where key = $1) and i.number = $2 and u.email = $3`,
      [projectKey, Number(number), email],
    );
  });
}

/** Set (or clear, with nulls) an ticket's start/due dates directly (calendar seeding). */
export async function setTicketDates(key: string, startDate: string | null, dueDate: string | null): Promise<void> {
  await withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    await client.query(
      `update tickets i set start_date = $3, due_date = $4
       where i.project_id = (select id from projects where key = $1) and i.number = $2`,
      [projectKey, Number(number), startDate, dueDate],
    );
  });
}

/** Insert a minimal meeting row for the calendar spec; returns its id. */
export async function createMeetingRow(title: string, meetingDate: string): Promise<string> {
  return withDb(async (client) => {
    const rows = await client.query<{ id: string }>(
      `insert into meetings (workspace_id, project_id, agenda_page_id, title, meeting_date, created_by)
       select p.workspace_id, p.id, pg.id, $1, $2, u.id from projects p
       cross join pages pg cross join users u
       where p.key = 'DEMO' and pg.id = '00000000-0000-4000-8000-000000000071' and u.email = 'owner@example.test'
       returning id`,
      [title, meetingDate],
    );
    return rows.rows[0]?.id ?? "";
  });
}

/** Delete a meeting row created by createMeetingRow. */
export async function deleteMeetingRow(id: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("delete from meetings where id = $1", [id]);
  });
}

/** Page ids are uuids in URLs; capture the one a create flow just published. */
export function pageIdFromUrl(url: string): string {
  const match = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(url);
  if (!match) throw new Error(`No page id in URL: ${url}`);
  return match[0];
}

/**
 * Make a page look untouched for `days` (stale radar seeding): the
 * pages_set_updated_at trigger would silently undo a plain UPDATE, so it is
 * disabled for the duration. Optionally reassigns the owner and clears the
 * view history so the page reads as never-viewed.
 */
export async function backdateWikiPage(pageId: string, days: number, ownerEmail?: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("ALTER TABLE pages DISABLE TRIGGER pages_set_updated_at");
    try {
      if (ownerEmail) {
        await client.query(
          "UPDATE pages SET updated_at = now() - ($2 * interval '1 day'), owner_id = (SELECT id FROM users WHERE email = $3) WHERE id = $1",
          [pageId, days, ownerEmail],
        );
      } else {
        await client.query("UPDATE pages SET updated_at = now() - ($2 * interval '1 day') WHERE id = $1", [pageId, days]);
      }
    } finally {
      await client.query("ALTER TABLE pages ENABLE TRIGGER pages_set_updated_at");
    }
    await client.query("DELETE FROM page_daily_views WHERE page_id = $1", [pageId]);
  });
}

/** Move a page's review due date into the past (or future when negative). */
export async function setPageReviewDueOn(pageId: string, daysAgo: number): Promise<void> {
  await withDb(async (client) => {
    await client.query("UPDATE pages SET review_due_on = (CURRENT_DATE - ($2 * interval '1 day'))::date WHERE id = $1", [pageId, daysAgo]);
  });
}

/** Notifications of one type for one page and recipient (watch/stale fan-out polls). */
export async function countPageNotifications(email: string, type: string, pageId: string): Promise<number> {
  return withDb(async (client) => {
    const rows = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM notifications n JOIN users u ON u.id = n.user_id
       WHERE u.email = $1 AND n.type = $2 AND n.page_id = $3`,
      [email, type, pageId],
    );
    return Number(rows.rows[0]?.n ?? 0);
  });
}

/** Notifications of one type for one recipient (digest pending-row polls). */
export async function countUserNotifications(email: string, type: string): Promise<number> {
  return withDb(async (client) => {
    const rows = await client.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = $1 AND n.type = $2",
      [email, type],
    );
    return Number(rows.rows[0]?.n ?? 0);
  });
}

export async function setUserDeactivated(email: string, deactivated: boolean): Promise<void> {
  await withDb(async (client) => {
    await client.query("UPDATE users SET deactivated_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE email = $1", [email, deactivated]);
  });
}

/** Test-only: clear a rate-limit key prefix (e.g. `totp:`). */
export async function clearRateLimits(prefix: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("DELETE FROM rate_limits WHERE key LIKE $1", [`${prefix}%`]);
  });
}

/** Test-only: allow a fresh TOTP step to be reused immediately after setup. */
export async function clearTotpLastUsedStep(email: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("UPDATE users SET totp_last_used_step = NULL WHERE email = $1", [email]);
  });
}

export async function pageTicketRefs(pageId: string): Promise<string[]> {
  return withDb(async (client) => {
    const rows = await client.query<{ ticket_id: string }>("select ticket_id from page_ticket_refs where page_id = $1", [pageId]);
    return rows.rows.map((row) => row.ticket_id);
  });
}

/** Number of watchers on an ticket, read directly so cached pages cannot mislead. */
export async function watcherCount(key: string): Promise<number> {
  return withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    const rows = await client.query<{ n: string }>(
      `select count(*)::text as n from ticket_watchers iw
       join tickets i on i.id = iw.ticket_id
       join projects p on p.id = i.project_id
       where p.key = $1 and i.number = $2`,
      [projectKey, Number(number)],
    );
    return Number(rows.rows[0]?.n ?? 0);
  });
}

/** Put a KEY link into the published version of a page (marks survive jsonb). */
export async function setPageTicketLink(pageId: string, ticketKey: string): Promise<void> {
  await withDb(async (client) => {
    const page = await client.query<{ currentVersionId: string }>(
      'select current_version_id as "currentVersionId" from pages where id = $1',
      [pageId],
    );
    const versionId = page.rows[0]?.currentVersionId;
    if (!versionId) throw new Error(`Page ${pageId} has no published version`);
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Related work",
              marks: [{ type: "link", attrs: { href: `/tickets/${ticketKey}` } }],
            },
          ],
        },
      ],
    };
    await client.query("update page_versions set content_json = $1 where id = $2", [JSON.stringify(content), versionId]);
  });
}

/** Record a wiki page reference to an ticket (what publishing a KEY link does). */
export async function linkPageToTicket(pageId: string, ticketKey: string): Promise<void> {
  await withDb(async (client) => {
    const [projectKey, number] = ticketKey.split("-");
    const ticket = await client.query<{ id: string }>(
      "select i.id from tickets i join projects p on p.id = i.project_id where p.key = $1 and i.number = $2",
      [projectKey, Number(number)],
    );
    const ticketId = ticket.rows[0]?.id;
    if (!ticketId) throw new Error(`No ticket ${ticketKey}`);
    await client.query("insert into page_ticket_refs (page_id, ticket_id) values ($1, $2) on conflict do nothing", [pageId, ticketId]);
  });
}

/** Activity events retained for an ticket after it is archived. */
export async function ticketEventFields(key: string): Promise<Array<{ type: string; field: string | null }>> {
  return withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    const rows = await client.query<{ type: string; field: string | null }>(
      `select e.type, e.payload->>'field' as field from ticket_events e
       join tickets i on i.id = e.ticket_id
       join projects p on p.id = i.project_id
       where p.key = $1 and i.number = $2`,
      [projectKey, Number(number)],
    );
    return rows.rows;
  });
}

/** Persisted plain-text description of an ticket (local drafts never reach this). */
export async function ticketDescriptionText(key: string): Promise<string | null> {
  return withDb(async (client) => {
    const [projectKey, number] = key.split("-");
    const rows = await client.query<{ text: string | null }>(
      `select i.description_text as text from tickets i
       join projects p on p.id = i.project_id
       where p.key = $1 and i.number = $2`,
      [projectKey, Number(number)],
    );
    return rows.rows[0]?.text ?? null;
  });
}

/** Target row recorded for a source object by the importer, e.g. `page:250`. */
export async function importRefEntity(source: string, externalId: string): Promise<string | null> {
  return withDb(async (client) => {
    const rows = await client.query<{ entity_id: string }>(
      "select entity_id from import_refs where source = $1 and external_id = $2 order by created_at desc limit 1",
      [source, externalId],
    );
    return rows.rows[0]?.entity_id ?? null;
  });
}

/** Distinct session tokens for concurrent load probes. */
export async function createSessions(email: string, count: number): Promise<string[]> {
  return withDb(async (client) => {
    const user = await client.query<{ id: string }>("SELECT id FROM users WHERE email = $1 LIMIT 1", [email]);
    const userId = user.rows[0]?.id;
    if (!userId) throw new Error(`No user ${email}`);
    const tokens: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const { token, values } = newSessionValues(userId);
      await client.query(
        `INSERT INTO sessions (user_id, token_hash, mfa_pending, expires_at, last_seen_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, values.tokenHash, values.mfaPending, values.expiresAt, values.lastSeenAt, now()],
      );
      tokens.push(token);
    }
    return tokens;
  });
}

/** 500 tickets in a dedicated project for the documented scale limit check. */
export async function seedScaleProject(key: string): Promise<void> {
  await withDb(async (client) => {
    const workspace = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = 'demo' LIMIT 1");
    const owner = await client.query<{ id: string }>("SELECT id FROM users WHERE email = 'owner@example.test' LIMIT 1");
    const workspaceId = workspace.rows[0]?.id;
    const reporterId = owner.rows[0]?.id;
    if (!workspaceId || !reporterId) throw new Error("Missing demo workspace/owner for scale fixture");
    const project = await client.query<{ id: string }>(
      `INSERT INTO projects (workspace_id, key, name, next_ticket_number)
       VALUES ($1, $2, 'Scale project', 501)
       ON CONFLICT (workspace_id, key) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [workspaceId, key],
    );
    const projectId = project.rows[0]?.id;
    if (!projectId) throw new Error("Scale project fixture failed");
    const status = await client.query<{ id: string }>("SELECT id FROM statuses WHERE workspace_id = $1 AND key = 'todo' LIMIT 1", [
      workspaceId,
    ]);
    const type = await client.query<{ id: string }>("SELECT id FROM ticket_types WHERE workspace_id = $1 AND key = 'task' LIMIT 1", [
      workspaceId,
    ]);
    const statusId = status.rows[0]?.id;
    const typeId = type.rows[0]?.id;
    if (!statusId || !typeId) throw new Error("Scale project fixture failed");
    await client.query("DELETE FROM tickets WHERE project_id = $1", [projectId]);
    await client.query(
      `INSERT INTO tickets (project_id, number, title, reporter_id, status_id, type_id, rank)
       SELECT $1, i, 'Scale ticket ' || i, $2, $3, $4, 'r' || lpad(i::text, 6, '0')
       FROM generate_series(1, 500) AS i`,
      [projectId, reporterId, statusId, typeId],
    );
  });
}

export async function deleteScaleProject(key: string): Promise<void> {
  await withDb(async (client) => {
    await client.query("DELETE FROM projects WHERE key = $1 AND workspace_id = (SELECT id FROM workspaces WHERE slug = 'demo')", [key]);
  });
}

export async function setAnnouncementEndsAt(message: string, past: boolean): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      "UPDATE announcements SET ends_at = CASE WHEN $2 THEN now() - interval '1 hour' ELSE now() + interval '1 day' END WHERE message = $1",
      [message, past],
    );
  });
}

export async function countAdminAudit(action: string, slug: string): Promise<number> {
  return withDb(async (client) => {
    const rows = await client.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM admin_audit
       WHERE action = $1 AND (detail->>'slug') = $2 AND created_at > now() - interval '10 minutes'`,
      [action, slug],
    );
    return Number(rows.rows[0]?.total ?? 0);
  });
}

/** A workspace with exactly one owner, for last-owner guard checks. */
export async function createSingleOwnerWorkspace(slug: string, ownerEmail: string): Promise<void> {
  await withDb(async (client) => {
    const owner = await client.query<{ id: string }>("SELECT id FROM users WHERE email = $1 LIMIT 1", [ownerEmail]);
    const id = owner.rows[0]?.id;
    if (!id) throw new Error(`No user ${ownerEmail}`);
    await client.query(`INSERT INTO workspaces (slug, name, created_by) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING`, [
      slug,
      "Single Owner Workspace",
      id,
    ]);
    await client.query(
      `INSERT INTO memberships (workspace_id, user_id, role, joined_at)
       SELECT id, $2, 'owner', now() FROM workspaces WHERE slug = $1 ON CONFLICT DO NOTHING`,
      [slug, id],
    );
  });
}

/** A system admin with no TOTP secret enrolled (2FA is optional for admins). */
export async function createAdminWithoutTotp(email: string): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO users (email, name, system_role) VALUES ($1, 'E2E Admin No TOTP', 'admin') ON CONFLICT (email) DO NOTHING`,
      [email],
    );
    await client.query("UPDATE users SET system_role = 'admin', totp_enabled = false, totp_secret_enc = NULL WHERE email = $1", [email]);
    await client.query("INSERT INTO user_settings (user_id) SELECT id FROM users WHERE email = $1 ON CONFLICT DO NOTHING", [email]);
  });
}

export async function setEmailDigest(email: string, digest: "off" | "daily"): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO user_settings (user_id, email_digest) SELECT id, $2 FROM users WHERE email = $1
       ON CONFLICT (user_id) DO UPDATE SET email_digest = EXCLUDED.email_digest`,
      [email, digest],
    );
  });
}

/** A ready attachment row for authorization checks (no object is uploaded). */
export async function createAttachment(slug: string, uploaderEmail: string, filename: string): Promise<string> {
  return withDb(async (client) => {
    const owner = await client.query<{ id: string }>("SELECT id FROM users WHERE email = $1 LIMIT 1", [uploaderEmail]);
    const workspace = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = $1 LIMIT 1", [slug]);
    const uploaderId = owner.rows[0]?.id;
    const workspaceId = workspace.rows[0]?.id;
    if (!uploaderId || !workspaceId) throw new Error(`Cannot create attachment fixture for ${slug}`);
    // Every attachment needs exactly one parent (attachments_single_parent_check);
    // a wiki page in a shared space keeps the download authorization meaningful.
    const space = await client.query<{ id: string }>(
      `INSERT INTO spaces (workspace_id, key, name, created_by) VALUES ($1, 'E2EFIX', 'E2E fixtures', $2)
       ON CONFLICT (workspace_id, key) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [workspaceId, uploaderId],
    );
    const page = await client.query<{ id: string }>(
      `INSERT INTO pages (space_id, title, created_by, rank) VALUES ($1, 'E2E attachment fixture', $2, 'a0') RETURNING id`,
      [space.rows[0]?.id, uploaderId],
    );
    const pageId = page.rows[0]?.id;
    if (!pageId) throw new Error("Attachment fixture page failed");
    const storageKey = `fixtures/${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const row = await client.query<{ id: string }>(
      `INSERT INTO attachments (workspace_id, uploader_id, page_id, filename, mime_type, size_bytes, storage_key, status)
       VALUES ($1, $2, $3, $4, 'text/plain', 12, $5, 'ready') RETURNING id`,
      [workspaceId, uploaderId, pageId, filename, storageKey],
    );
    const id = row.rows[0]?.id;
    if (!id) throw new Error("Attachment fixture failed");
    return id;
  });
}

export async function archiveWorkspace(slug: string, archived: boolean): Promise<void> {
  await withDb(async (client) => {
    await client.query("UPDATE workspaces SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE slug = $1", [slug, archived]);
  });
}

export async function setAttachmentQuota(slug: string, bytes: number | null): Promise<void> {
  await withDb(async (client) => {
    await client.query("UPDATE workspaces SET attachment_quota_bytes = $2 WHERE slug = $1", [slug, bytes]);
  });
}

/** The in-app mock provider, addressed the way a workspace owner would configure it. */
/**
 * Remove saved filters left behind by the list specs: every save is named with a
 * timestamp, so they pile up until the Saved menu no longer fits on screen.
 */
export async function clearSavedFilters(slug = "demo"): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM saved_filters sf
       USING workspaces w
       WHERE sf.workspace_id = w.id
         AND w.slug = $1
         AND sf.user_id = (SELECT id FROM users WHERE email = 'owner@example.test' LIMIT 1)`,
      [slug],
    );
  });
}

export const MOCK_AI_BASE_URL = `${process.env.E2E_BASE_URL ?? "http://localhost:4000"}/api/mock/ai/v1`;
export const MOCK_AI_MODEL = "mock-model";
export const MOCK_AI_KEY = "sk-e2e-mock-key";

/** Remove a workspace's AI configuration so a spec starts from "not configured". */
export async function resetAiSettings(slug = "demo"): Promise<void> {
  await withDb(async (client) => {
    await client.query("DELETE FROM workspace_ai_settings WHERE workspace_id = (SELECT id FROM workspaces WHERE slug = $1)", [slug]);
  });
}

/** Insert an AI configuration through the real encryption helper (owner is the actor). */
export async function configureAiSettings(
  slug = "demo",
  options: { baseUrl?: string; model?: string; apiKey?: string | null; enabled?: boolean } = {},
): Promise<void> {
  await withDb(async (client) => {
    const workspace = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE slug = $1 LIMIT 1", [slug]);
    const owner = await client.query<{ id: string }>("SELECT id FROM users WHERE email = 'owner@example.test' LIMIT 1");
    const workspaceId = workspace.rows[0]?.id;
    const userId = owner.rows[0]?.id;
    if (!workspaceId || !userId) throw new Error(`Cannot configure AI for ${slug}`);
    const apiKey = options.apiKey === undefined ? MOCK_AI_KEY : options.apiKey;
    await client.query(
      `INSERT INTO workspace_ai_settings (workspace_id, base_url, model, api_key_enc, enabled, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6)
       ON CONFLICT (workspace_id) DO UPDATE SET
         base_url = EXCLUDED.base_url,
         model = EXCLUDED.model,
         api_key_enc = EXCLUDED.api_key_enc,
         enabled = EXCLUDED.enabled,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()`,
      [
        workspaceId,
        options.baseUrl ?? MOCK_AI_BASE_URL,
        options.model ?? MOCK_AI_MODEL,
        apiKey ? encryptAiKey(apiKey, workspaceId) : null,
        options.enabled ?? true,
        userId,
      ],
    );
  });
}

/** Store a user's UI locale directly; null means "follow the browser/cookie". */
export async function setUserLocale(email: string, locale: "en" | "ja" | null): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO user_settings (user_id, locale) SELECT id, $2 FROM users WHERE email = $1
       ON CONFLICT (user_id) DO UPDATE SET locale = EXCLUDED.locale`,
      [email, locale],
    );
  });
}
