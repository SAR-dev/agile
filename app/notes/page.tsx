import { redirect } from "next/navigation";
import { NotesWorkspace } from "@/components/notes/notes-workspace";
import { getNote, listNotes } from "@/lib/notes/service";
import { getCtx } from "@/lib/permissions/ctx";

export const instant = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ note?: string }> }) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const { note: requested } = await searchParams;
  const [page, selected] = await Promise.all([
    listNotes(ctx),
    typeof requested === "string" && UUID_RE.test(requested) ? getNote(ctx, requested).catch(() => null) : Promise.resolve(null),
  ]);
  const initialNote = selected ?? page.items[0] ?? null;
  return (
    <NotesWorkspace
      initialNotes={page.items}
      initialNote={initialNote}
      initialCursor={page.nextCursor}
      // Without a note in the address, a phone starts on the list.
      openedFromUrl={selected !== null}
    />
  );
}
