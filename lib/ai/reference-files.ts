import "server-only";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import type { ReferenceFile, ReferenceId } from "./reference-types";

export const MAX_REFERENCE_FILES = 10;

/**
 * Downloadable files of the referenced tickets (their comments included) and pages, newest first.
 * The caller must have looked the references up under the reader's access; the download route checks again.
 */
export async function referenceFileLookup(refs: readonly ReferenceId[]): Promise<(refs: readonly ReferenceId[]) => ReferenceFile[]> {
  const tickets = [...new Set(refs.filter((ref) => ref.kind === "ticket").map((ref) => ref.id))];
  const pages = [...new Set(refs.filter((ref) => ref.kind === "page").map((ref) => ref.id))];
  if (tickets.length === 0 && pages.length === 0) return () => [];
  const rows = await db
    .select({ id: A.id, name: A.filename, sizeBytes: A.sizeBytes, ticketId: A.ticketId, pageId: A.pageId, commentTicketId: C.ticketId })
    .from(A)
    .leftJoin(C, eq(C.id, A.commentId))
    .where(
      and(
        eq(A.status, "ready"),
        isNull(A.deletedAt),
        isNull(C.deletedAt),
        or(
          tickets.length ? inArray(A.ticketId, tickets) : undefined,
          tickets.length ? inArray(C.ticketId, tickets) : undefined,
          pages.length ? inArray(A.pageId, pages) : undefined,
        ),
      ),
    )
    .orderBy(desc(A.createdAt), A.id);
  return (wanted) => {
    const ids = new Set(wanted.map((ref) => ref.id));
    return rows
      .filter((row) => [row.ticketId, row.commentTicketId, row.pageId].some((parent) => parent && ids.has(parent)))
      .slice(0, MAX_REFERENCE_FILES)
      .map(({ id, name, sizeBytes }) => ({ id, name, sizeBytes }));
  };
}

export async function referenceFiles(refs: readonly ReferenceId[]): Promise<ReferenceFile[]> {
  return (await referenceFileLookup(refs))(refs);
}
