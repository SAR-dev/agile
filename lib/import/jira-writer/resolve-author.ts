import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { now } from "@/lib/time";

/**
 * Name-only sources (CSV exports without emails) still need a stable key for
 * placeholder accounts: lower-case the display name, collapse every run of
 * non-alphanumerics to one dot, and use the reserved .test TLD (RFC 6761) so
 * the account is recognisably synthetic.
 */
/** Readable placeholder names for anonymized source IDs (e.g. `000184878be0`). */
const IMPORTED_NAMES = [
  "Ava Chen",
  "Liam Patel",
  "Maya Sato",
  "Noah Brooks",
  "Sofia Rossi",
  "Ethan Park",
  "Zoe Martin",
  "Omar Haddad",
  "Emma Wilson",
  "Kai Nakamura",
  "Nora Lind",
  "Leo Garcia",
];

function readableName(displayName: string): string {
  const clean = displayName.trim();
  if (!/^[0-9a-f]{8,}$/i.test(clean)) return clean.slice(0, 80);
  let hash = 0;
  for (const char of clean) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return IMPORTED_NAMES[Math.abs(hash) % IMPORTED_NAMES.length] ?? "Imported user";
}

export function derivedEmail(displayName: string): string | undefined {
  const slug = displayName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  return slug ? `${slug}@imported.test` : undefined;
}

/**
 * Existing account for an email; with --create-users, a deactivated
 * placeholder account with a membership (decision D2); otherwise the operator.
 * Sources without emails key the lookup on an email derived from the display
 * name, so re-imports resolve the placeholders a previous run created.
 * A system admin keeps no membership — their system role governs only /admin
 * (docs/decisions.md) — so the import records their authorship alone.
 */
export async function resolveAuthor<Fallback extends string | null>(
  email: string | undefined,
  displayName: string,
  fallbackId: Fallback,
  options: { createUsers: boolean; workspaceId: string },
): Promise<string | Fallback> {
  const name = readableName(displayName);
  const normalised = email?.trim().toLowerCase() || derivedEmail(name);
  if (!normalised) return fallbackId;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalised)).limit(1);
  if (user) return user.id;
  if (!options.createUsers) return fallbackId;

  const [created] = await db
    .insert(users)
    .values({ email: normalised, name, deactivatedAt: now() })
    .onConflictDoNothing()
    .returning({ id: users.id });
  let id = created?.id;
  if (!id) {
    // The insert lost a race with an existing account: re-read it and check
    // its role before granting a membership.
    const [existing] = await db
      .select({ id: users.id, systemRole: users.systemRole })
      .from(users)
      .where(eq(users.email, normalised))
      .limit(1);
    if (!existing) return fallbackId;
    if (existing.systemRole === "admin") return existing.id;
    id = existing.id;
  }
  await db
    .insert(memberships)
    .values({ workspaceId: options.workspaceId, userId: id, role: "member", joinedAt: now() })
    .onConflictDoNothing();
  return id;
}

/**
 * The account for a source assignee, or null when there is none to use. Unlike
 * authorship, assignment never falls back to the operator, and only workspace
 * members can be assignees.
 */
export async function resolveAssignee(
  email: string | undefined,
  displayName: string,
  options: { createUsers: boolean; workspaceId: string },
): Promise<string | null> {
  const userId = await resolveAuthor(email, displayName, null, options);
  if (!userId) return null;
  const [membership] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, options.workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  return membership?.userId ?? null;
}
