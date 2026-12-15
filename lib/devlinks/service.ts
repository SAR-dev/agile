import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { issueDevLinks as DL } from "@/db/schema/api";
import { issues as I, issueEvents } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { one } from "@/lib/db/one";
import { issueByKey } from "@/lib/issues/lookup";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { parseIssueKey } from "@/lib/utils";

/**
 * External dev links on issues (G1): the storage + upsert core inbound
 * webhooks (G2) and auto-linking (G3) write through, and the issue
 * Development panel reads. Upserts are idempotent per
 * (provider, external, issue); timeline events fire only on first sight or
 * a real state/title change, so re-deliveries stay silent.
 */
export const DEV_LINK_KINDS = ["branch", "pr", "mr", "commit", "deployment"] as const;
export type DevLinkKind = (typeof DEV_LINK_KINDS)[number];
export const DEV_LINK_STATES = ["open", "draft", "merged", "closed", "active", "failed", "success", "unknown"] as const;
export type DevLinkState = (typeof DEV_LINK_STATES)[number];

export type DevLinkView = {
  id: string;
  provider: string;
  kind: DevLinkKind;
  title: string;
  url: string | null;
  state: DevLinkState;
  detail: Record<string, unknown> | null;
  issueKey: string;
  lastSeenAt: string;
  createdAt: string;
};

export type UpsertDevLinkInput = {
  workspaceId: string;
  provider: string;
  kind: DevLinkKind;
  externalId: string;
  issueKey: string;
  /** Optional on updates: omit (or blank) to keep the existing title. */
  title?: string;
  url?: string | null;
  /** Null/omitted on updates keeps the existing state (detail-only updates, e.g. checks failed); creates default to "unknown". */
  state?: DevLinkState | null;
  detail?: Record<string, unknown> | null;
  /** User the event is attributed to (endpoint creator for inbound, null for pure system posts). */
  actorId?: string | null;
};

type DevLinkRow = typeof DL.$inferSelect;

function toView(row: DevLinkRow, issueKey: string): DevLinkView {
  return {
    id: row.id,
    provider: row.provider,
    kind: row.kind as DevLinkKind,
    title: row.title,
    url: row.url,
    state: (DEV_LINK_STATES as readonly string[]).includes(row.state) ? (row.state as DevLinkState) : "unknown",
    detail: row.detail ?? null,
    issueKey,
    lastSeenAt: row.lastSeenAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Creates or updates one dev link for an issue key in this workspace.
 * Returns null when the key does not resolve inside the workspace (callers
 * count and log; delivery must never fail on unknown keys).
 */
export async function upsertDevLink(input: UpsertDevLinkInput): Promise<{ link: DevLinkView; created: boolean; changed: boolean } | null> {
  const parsed = parseIssueKey(input.issueKey);
  if (!parsed) return null;
  const issue = await one(
    db
      .select({ id: I.id })
      .from(I)
      .innerJoin(P, eq(P.id, I.projectId))
      .where(and(eq(P.workspaceId, input.workspaceId), eq(P.key, parsed.projectKey), eq(I.number, parsed.number), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!issue) return null;

  const stamp = now();
  const state: DevLinkState = input.state ?? "unknown";
  const incomingTitle = input.title?.trim() ? input.title : null;
  return db.transaction(async (tx) => {
    const findExisting = async () => {
      // FOR UPDATE so the merge below reads a row no concurrent delivery
      // can change underneath us (lost-update / double-event race).
      const [row] = await tx
        .select()
        .from(DL)
        .where(and(eq(DL.provider, input.provider), eq(DL.externalId, input.externalId), eq(DL.issueId, issue.id)))
        .for("update")
        .limit(1);
      return row;
    };
    let existing = await findExisting();
    if (!existing) {
      // Two deliveries for one PR can arrive together (opened + synchronize).
      // The loser of the insert race falls through to the update path below
      // instead of failing on the unique constraint.
      const [created] = await tx
        .insert(DL)
        .values({
          workspaceId: input.workspaceId,
          issueId: issue.id,
          provider: input.provider,
          kind: input.kind,
          externalId: input.externalId,
          title: incomingTitle ?? input.externalId,
          url: input.url ?? null,
          state,
          detail: input.detail ?? null,
          createdBy: input.actorId ?? null,
          lastSeenAt: stamp,
        })
        .onConflictDoNothing({ target: [DL.provider, DL.externalId, DL.issueId] })
        .returning();
      if (created) {
        if (input.actorId) {
          await tx.insert(issueEvents).values({
            issueId: issue.id,
            actorId: input.actorId,
            type: "dev_link_added",
            payload: {
              provider: input.provider,
              kind: input.kind,
              externalId: input.externalId,
              title: input.title,
              state,
              url: input.url ?? null,
            },
          });
        }
        return { link: toView(created, input.issueKey), created: true, changed: true };
      }
      existing = await findExisting();
      if (!existing) return null;
    }
    const nextState: DevLinkState = input.state ?? (existing.state as DevLinkState);
    const nextTitle = incomingTitle ?? existing.title;
    const nextDetail = input.detail ? { ...(existing.detail ?? {}), ...input.detail } : existing.detail;
    const changed =
      existing.state !== nextState ||
      existing.title !== nextTitle ||
      (existing.url ?? null) !== (input.url ?? null) ||
      JSON.stringify(existing.detail ?? null) !== JSON.stringify(nextDetail ?? null);
    const [updated] = await tx
      .update(DL)
      .set({
        title: nextTitle,
        url: input.url ?? existing.url,
        state: nextState,
        detail: nextDetail,
        lastSeenAt: stamp,
        updatedAt: stamp,
      })
      .where(eq(DL.id, existing.id))
      .returning();
    if (!updated) return null;
    if (changed && input.actorId) {
      await tx.insert(issueEvents).values({
        issueId: issue.id,
        actorId: input.actorId,
        type: "dev_link_updated",
        payload: {
          provider: input.provider,
          kind: input.kind,
          externalId: input.externalId,
          title: nextTitle,
          fromState: existing.state,
          toState: nextState,
          url: input.url ?? existing.url,
        },
      });
    }
    return { link: toView(updated, input.issueKey), created: false, changed };
  });
}

/** Dev links for one issue, most recently seen first (callers need issue:view). */
export async function listDevLinks(ctx: Ctx, workspaceId: string, key: string): Promise<DevLinkView[]> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  const rows = await db.select().from(DL).where(eq(DL.issueId, issue.id)).orderBy(desc(DL.lastSeenAt), desc(DL.createdAt));
  return rows.map((row) => toView(row, key));
}
