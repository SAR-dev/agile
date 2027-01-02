import { eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { pages, spaces } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { can } from "@/lib/permissions/can";
import { loadSpace, resolvePageAccess, spaceResource } from "@/lib/wiki/shared";
import type { MeetingAgendaView } from "./types";

export type AgendaRow = {
  pageId: string;
  spaceKey: string;
  title: string;
  inheritSpaceAccess: boolean;
  archivedAt: Date | null;
  deletedAt: Date | null;
};
export type AgendaState = "ok" | "restricted" | "missing";

export async function loadAgendaRows(pageIds: readonly string[]): Promise<Map<string, AgendaRow>> {
  const out = new Map<string, AgendaRow>();
  if (pageIds.length === 0) return out;
  const rows = await db
    .select({
      pageId: pages.id,
      spaceKey: spaces.key,
      title: pages.title,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      archivedAt: pages.archivedAt,
      deletedAt: pages.deletedAt,
    })
    .from(pages)
    .innerJoin(spaces, eq(pages.spaceId, spaces.id))
    .where(inArray(pages.id, [...pageIds]));
  for (const row of rows) out.set(row.pageId, row);
  return out;
}

/** Missing/deleted/archived agenda ≠ restricted agenda: the UI words them differently and only missing can be recreated. */
export function agendaMissing(row: AgendaRow | undefined): boolean {
  return !row || row.deletedAt !== null || row.archivedAt !== null;
}

export type ResolvedAgenda = { state: AgendaState; agenda: MeetingAgendaView | null };

/**
 * Agenda links only when the caller can actually view the page; the title never
 * leaks through a restricted space. Missing/archived/deleted agendas report
 * "missing" (recreatable); inaccessible ones report "restricted".
 *
 * Resolved in one batch: each distinct space is loaded once (not once per
 * meeting) and the per-page checks run in parallel, so a long meeting list does
 * not pay two sequential round trips per row.
 */
export async function resolveAgendas(
  ctx: Ctx,
  workspaceId: string,
  agendaRows: ReadonlyMap<string, AgendaRow>,
  pageIds: readonly string[],
  withEdit: boolean,
): Promise<Map<string, ResolvedAgenda>> {
  const out = new Map<string, ResolvedAgenda>();
  const live: AgendaRow[] = [];
  for (const pageId of new Set(pageIds)) {
    const row = agendaRows.get(pageId);
    if (row && !agendaMissing(row)) live.push(row);
    else out.set(pageId, { state: "missing", agenda: null });
  }
  const spacesByKey = new Map<string, Awaited<ReturnType<typeof loadSpace>> | null>();
  await Promise.all(
    [...new Set(live.map((row) => row.spaceKey))].map(async (key) => {
      try {
        spacesByKey.set(key, await loadSpace(ctx, workspaceId, key));
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        spacesByKey.set(key, null);
      }
    }),
  );
  await Promise.all(
    live.map(async (row) => {
      const space = spacesByKey.get(row.spaceKey);
      if (!space) {
        out.set(row.pageId, { state: "restricted", agenda: null });
        return;
      }
      const pageAccess = await resolvePageAccess(ctx, workspaceId, space.s, space.memberAccess, {
        id: row.pageId,
        inheritSpaceAccess: row.inheritSpaceAccess,
      });
      const resource = { workspaceId, space: spaceResource(space.s, space.memberAccess), pageAccess };
      if (!can(ctx, "page:view", resource)) {
        out.set(row.pageId, { state: "restricted", agenda: null });
        return;
      }
      out.set(row.pageId, {
        state: "ok",
        agenda: { pageId: row.pageId, spaceKey: row.spaceKey, title: row.title, canEdit: withEdit && can(ctx, "page:edit", resource) },
      });
    }),
  );
  return out;
}

/**
 * The agenda page holds the agenda and the running notes. Outcomes are NOT a
 * heading here: the meeting's own `outcomes` field is the single place they
 * are recorded, so there is never a second, diverging copy in the page.
 */
const SKELETON_HEADINGS: Record<string, [string, string]> = {
  ja: ["議題", "メモ"],
};

export function agendaSkeleton(meetingDate: string, locale: string) {
  const [agenda, notes] = SKELETON_HEADINGS[locale] ?? ["Agenda", "Notes"];
  const heading = (text: string) => ({
    type: "heading",
    attrs: { level: 2 },
    content: [{ type: "text", text }],
  });
  const paragraph = { type: "paragraph" };
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: meetingDate }] }, heading(agenda), paragraph, heading(notes), paragraph],
  } as { type: string; content: Record<string, unknown>[] } & Record<string, unknown>;
}

/** The agenda shared by every occurrence of a repeating meeting: the skeleton without a date line. */
export function seriesAgendaSkeleton(firstDate: string, locale: string) {
  const skeleton = agendaSkeleton(firstDate, locale);
  return { ...skeleton, content: skeleton.content.slice(1) };
}
