"use client";

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Editor } from "@tiptap/react";
import { GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  createNoteAction,
  deleteNoteAction,
  getNoteAction,
  listNotesAction,
  reorderNoteAction,
  updateNoteAction,
} from "@/app/actions/notes";
import { useDragSensors } from "@/components/board/dnd-setup";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { EditorShell } from "@/components/wiki/editor-shell";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/editor/validate-content";
import { formatDate, formatDateTime } from "@/lib/format/date";
import { clearDraft, readDraft, sameNoteContent, writeDraft } from "@/lib/notes/draft";
import type { NoteView } from "@/lib/notes/service";
import { toSingleLine } from "@/lib/single-line";
import { cn } from "@/lib/utils";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

function NoteRow({
  note,
  active,
  unsaved,
  sortable,
  locale,
  onSelect,
}: {
  note: NoteView;
  active: boolean;
  unsaved: boolean;
  sortable: boolean;
  locale: string;
  onSelect: () => void;
}) {
  const t = useTranslations("notes");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: note.id,
    data: { title: note.title || t("untitled") },
    disabled: !sortable,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group relative flex items-start gap-1 rounded-lg border border-transparent px-1.5 py-2 text-left",
        active && "border-border bg-primary-subtle",
        !active && "hover:bg-accent/60",
        isDragging && "z-10 border-border bg-card shadow-md",
      )}
    >
      {sortable ? (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t("dragNote", { title: note.title || t("untitled") })}
          className="mt-0.5 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical aria-hidden="true" className="size-4" strokeWidth={1.5} />
        </button>
      ) : null}
      <button type="button" onClick={onSelect} aria-current={active || undefined} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{note.title || t("untitled")}</span>
          {unsaved ? (
            <span role="img" aria-label={t("unsaved")} title={t("unsaved")} className="size-2 shrink-0 rounded-full bg-primary" />
          ) : null}
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{note.bodyText || "—"}</p>
        <time
          dateTime={note.updatedAt}
          title={formatDateTime(note.updatedAt, locale)}
          className="mt-1 block text-[11px] text-muted-foreground"
        >
          {formatDate(note.updatedAt, locale)}
        </time>
      </button>
    </li>
  );
}

type Page = { items: NoteView[]; cursor: string | null };

export function NotesWorkspace({
  initialNotes,
  initialNote,
  initialCursor,
  openedFromUrl,
}: {
  initialNotes: NoteView[];
  initialNote: NoteView | null;
  initialCursor: string | null;
  openedFromUrl: boolean;
}) {
  const t = useTranslations("notes");
  const tCommon = useTranslations("common");
  const tDrag = useTranslations("board");
  const locale = useLocale();
  const sensors = useDragSensors();
  const listPanel = useResizableWidth("layout:notes-list-width", { defaultWidth: 280, min: 220, max: 400 });

  const [list, setList] = React.useState<Page>({ items: initialNotes, cursor: initialCursor });
  const [query, setQuery] = React.useState("");
  const [found, setFound] = React.useState<(Page & { query: string }) | null>(null);
  const [selected, setSelected] = React.useState<NoteView | null>(initialNote);
  const [title, setTitle] = React.useState(initialNote?.title ?? "");
  const [content, setContent] = React.useState<EditorJson>(initialNote?.bodyJson ?? EMPTY_DOC);
  const [revision, setRevision] = React.useState(0);
  const [showEditor, setShowEditor] = React.useState(openedFromUrl);
  const [unsaved, setUnsaved] = React.useState<ReadonlySet<string>>(new Set());
  const [conflict, setConflict] = React.useState(false);
  // Notes open for reading; unsaved work and new notes open for editing.
  const [mode, setMode] = React.useState<"read" | "edit">("read");
  const [saving, setSaving] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);

  const editorRef = React.useRef<Editor | null>(null);
  const savingRef = React.useRef(false);
  // What is on screen right now, for callbacks that finish after the user has moved on.
  const current = React.useRef({ note: selected, title, content });
  current.current = { note: selected, title, content };

  const dirty = selected ? !sameNoteContent(selected, { title, bodyJson: content }) : false;
  const searching = query.trim() !== "";
  const shown = searching ? found : list;
  const items = shown?.items ?? [];

  const mark = React.useCallback((id: string, isUnsaved: boolean) => {
    setUnsaved((previous) => {
      if (previous.has(id) === isUnsaved) return previous;
      const next = new Set(previous);
      if (isUnsaved) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const discardDraft = React.useCallback(
    (id: string) => {
      clearDraft(id);
      mark(id, false);
    },
    [mark],
  );

  /** Applies a change to one note wherever it is listed. */
  const patchLists = React.useCallback((change: (items: NoteView[]) => NoteView[]) => {
    setList((page) => ({ ...page, items: change(page.items) }));
    setFound((page) => (page ? { ...page, items: change(page.items) } : page));
  }, []);
  const replaceInLists = React.useCallback(
    (note: NoteView) => patchLists((all) => all.map((item) => (item.id === note.id ? note : item))),
    [patchLists],
  );

  const setUrl = (noteId: string | null) => window.history.replaceState(null, "", noteId ? `/notes?note=${noteId}` : "/notes");

  /** Shows a note, restoring unsaved text this browser still holds for it. */
  const open = React.useCallback(
    (note: NoteView | null) => {
      let draft = note ? readDraft(note.id) : null;
      if (note && draft && sameNoteContent(note, draft)) {
        discardDraft(note.id);
        draft = null;
      }
      const next = { note, title: draft?.title ?? note?.title ?? "", content: draft?.bodyJson ?? note?.bodyJson ?? EMPTY_DOC };
      current.current = next;
      editorRef.current = null;
      setSelected(note);
      setTitle(next.title);
      setContent(next.content);
      // A fresh editor per opened note, so undo history never crosses notes.
      setRevision((value) => value + 1);
      setMode(draft ? "edit" : "read");
      setConflict(Boolean(draft?.baseUpdatedAt && draft.baseUpdatedAt !== note?.updatedAt));
      if (note && draft) mark(note.id, true);
    },
    [discardDraft, mark],
  );

  // Drafts live in this browser, so they can only be restored after the first render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, for the notes the server sent
  React.useEffect(() => {
    for (const note of initialNotes) if (readDraft(note.id)) mark(note.id, true);
    open(initialNote);
  }, []);

  const edit = (change: { title?: string; content?: EditorJson }) => {
    const { note } = current.current;
    if (!note) return;
    const next = { ...current.current, ...change };
    current.current = next;
    setTitle(next.title);
    setContent(next.content);
    const draft = { title: next.title, bodyJson: next.content };
    if (sameNoteContent(note, draft)) {
      discardDraft(note.id);
      setConflict(false);
      return;
    }
    // While in conflict the draft keeps its old base, so reopening it still warns.
    writeDraft(note.id, { ...draft, baseUpdatedAt: conflict ? (readDraft(note.id)?.baseUpdatedAt ?? note.updatedAt) : note.updatedAt });
    mark(note.id, true);
  };

  const select = (note: NoteView) => {
    setShowEditor(true);
    setUrl(note.id);
    // Reopening the note on screen would throw away the cursor, and the draft if storage is blocked.
    if (note.id !== selected?.id) open(note);
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const result = await createNoteAction({ title: "", bodyJson: EMPTY_DOC });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setQuery("");
      setList((page) => ({ ...page, items: [result.data, ...page.items] }));
      select(result.data);
      setMode("edit");
    } finally {
      setCreating(false);
    }
  };

  /** `finish` returns to the read view, unless more was typed while saving. */
  const save = async (finish = false) => {
    const { note, title: sentTitle, content: sentContent } = current.current;
    if (!note || savingRef.current || conflict) return;
    const sent = { title: sentTitle, bodyJson: sentContent };
    if (sameNoteContent(note, sent)) {
      if (finish) setMode("read");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await updateNoteAction({ noteId: note.id, ...sent, expectedUpdatedAt: note.updatedAt });
      if (!result.ok) {
        if (result.error.key === "notes.changed" && current.current.note?.id === note.id) setConflict(true);
        toast.error(result.error.message);
        return;
      }
      const updated = result.data;
      replaceInLists(updated);
      // The user may have kept typing, or opened another note, while this was in flight.
      const onScreen = current.current.note?.id === updated.id;
      const latest = onScreen ? { title: current.current.title, bodyJson: current.current.content } : readDraft(updated.id);
      if (!latest || sameNoteContent(sent, latest)) {
        discardDraft(updated.id);
        if (onScreen) setTitle(updated.title);
      } else {
        writeDraft(updated.id, { title: latest.title, bodyJson: latest.bodyJson, baseUpdatedAt: updated.updatedAt });
      }
      if (onScreen) {
        current.current = { ...current.current, note: updated };
        if (!latest || sameNoteContent(sent, latest)) current.current.title = updated.title;
        setSelected(updated);
        if (finish && (!latest || sameNoteContent(sent, latest))) setMode("read");
      }
      toast.success(t("saved"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Ctrl/Cmd+S saves from anywhere on the page instead of opening the browser's save dialog.
  const saveRef = React.useRef(save);
  saveRef.current = save;
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const discardChanges = () => {
    if (!selected) return;
    discardDraft(selected.id);
    open(selected);
  };

  const remove = async () => {
    if (!selected) return;
    const { id } = selected;
    const result = await deleteNoteAction({ noteId: id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    discardDraft(id);
    patchLists((all) => all.filter((item) => item.id !== id));
    if (current.current.note?.id !== id) return;
    const index = Math.max(
      0,
      items.findIndex((item) => item.id === id),
    );
    const rest = items.filter((item) => item.id !== id);
    const next = rest[Math.min(index, rest.length - 1)] ?? null;
    setShowEditor(false);
    setUrl(next?.id ?? null);
    open(next);
  };

  /** Fetches the saved note to resolve a conflict: take it, or keep the draft on top of it. */
  const resolveConflict = async (keepDraft: boolean) => {
    if (!selected) return;
    const result = await getNoteAction({ noteId: selected.id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    const note = result.data;
    replaceInLists(note);
    if (current.current.note?.id !== note.id) return;
    if (keepDraft) {
      writeDraft(note.id, { title: current.current.title, bodyJson: current.current.content, baseUpdatedAt: note.updatedAt });
      current.current = { ...current.current, note };
      setSelected(note);
      setConflict(false);
    } else {
      discardDraft(note.id);
      open(note);
    }
  };

  // Search runs on the server, so it also covers notes that are not loaded yet.
  React.useEffect(() => {
    const term = query.trim();
    if (!term) {
      setFound(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await listNotesAction({ query: term });
      if (cancelled) return;
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setFound({ query: term, items: result.data.items, cursor: result.data.nextCursor });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const loadMore = async () => {
    if (!shown?.cursor || loadingMore) return;
    const term = searching ? found?.query : undefined;
    setLoadingMore(true);
    try {
      const result = await listNotesAction({ cursor: shown.cursor, query: term });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      for (const note of result.data.items) if (readDraft(note.id)) mark(note.id, true);
      // A note dragged past the cursor would otherwise appear twice.
      const append = (page: Page) => {
        const have = new Set(page.items.map((item) => item.id));
        return { items: [...page.items, ...result.data.items.filter((item) => !have.has(item.id))], cursor: result.data.nextCursor };
      };
      if (term) setFound((page) => (page && page.query === term ? { ...append(page), query: term } : page));
      else setList(append);
    } finally {
      setLoadingMore(false);
    }
  };

  const onDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const previousItems = list.items;
    const from = previousItems.findIndex((item) => item.id === active.id);
    const to = previousItems.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    const reordered = arrayMove(previousItems, from, to);
    setList((page) => ({ ...page, items: reordered }));
    const result = await reorderNoteAction({
      noteId: String(active.id),
      beforeId: reordered[to - 1]?.id ?? null,
      afterId: reordered[to + 1]?.id ?? null,
    });
    if (!result.ok) {
      setList((page) => ({ ...page, items: previousItems }));
      toast.error(result.error.message);
      return;
    }
    replaceInLists(result.data);
  };

  return (
    <div className="flex h-[calc(100dvh-var(--banner-height)-44px)] min-h-0 w-full">
      <div
        className={cn(
          "relative flex h-full w-full shrink-0 flex-col border-r border-border bg-sidebar md:w-[var(--sidebar-width)]",
          selected && showEditor && "hidden md:flex",
        )}
        style={{ "--sidebar-width": `${listPanel.width}px` } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t("title")}</span>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t("newNote")}
            title={t("newNote")}
            disabled={creating}
            onClick={() => void create()}
          >
            <Plus aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <div className="border-b border-border p-2">
          <Input
            type="search"
            value={query}
            maxLength={100}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t("searchNotes")}
            placeholder={t("searchNotes")}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!shown ? null : items.length === 0 ? (
            <p className="px-2 py-4 text-xs text-muted-foreground">{t(searching ? "noResults" : "empty")}</p>
          ) : (
            <DndContext
              id="notes-list"
              sensors={sensors}
              collisionDetection={closestCenter}
              accessibility={{ announcements: dragAnnouncements((key, values) => tDrag(key, values)) }}
              onDragEnd={(event) => void onDragEnd(event)}
            >
              <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                <ul className="flex flex-col gap-1">
                  {items.map((note) => (
                    <NoteRow
                      key={note.id}
                      note={note}
                      active={selected?.id === note.id}
                      unsaved={unsaved.has(note.id)}
                      sortable={!searching}
                      locale={locale}
                      onSelect={() => select(note)}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          )}
          {shown?.cursor ? (
            <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" disabled={loadingMore} onClick={() => void loadMore()}>
              {t("loadMore")}
            </Button>
          ) : null}
        </div>
        <ResizeHandle label={t("resizeList")} edge="right" panel={listPanel} className="absolute inset-y-0 -right-1 z-40 hidden md:flex" />
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col", !(selected && showEditor) && "hidden md:flex")}>
        {selected ? (
          <>
            <div className="flex items-center gap-2 border-b border-border px-5 py-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="md:hidden"
                onClick={() => {
                  setShowEditor(false);
                  setUrl(null);
                }}
              >
                {t("title")}
              </Button>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t(dirty ? "unsaved" : "privateNotice")}</span>
              {mode === "read" ? (
                <Button type="button" size="sm" onClick={() => setMode("edit")}>
                  <Pencil aria-hidden="true" className="size-4" />
                  {t("edit")}
                </Button>
              ) : (
                <>
                  {dirty ? (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button type="button" size="sm" variant="ghost" disabled={saving}>
                          {t("discard")}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("discard")}</AlertDialogTitle>
                          <AlertDialogDescription>{t("discardConfirm")}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                          <AlertDialogAction onClick={discardChanges}>{t("discard")}</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : null}
                  <Button type="button" size="sm" disabled={saving || conflict} onClick={() => void save(true)}>
                    {t(dirty ? "save" : "done")}
                  </Button>
                </>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={t("delete")} title={t("delete")}>
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("delete")}</AlertDialogTitle>
                    <AlertDialogDescription>{t("deleteConfirm")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void remove()}>{t("delete")}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
            {conflict ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-border bg-primary-subtle px-5 py-2 text-xs">
                <span className="min-w-0 flex-1">
                  {t("conflict")} {t("draftKept")}
                </span>
                <Button type="button" variant="secondary" size="sm" onClick={() => void resolveConflict(true)}>
                  {t("keepDraft")}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => void resolveConflict(false)}>
                  {t("useSaved")}
                </Button>
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {mode === "read" ? (
                <article className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
                  <header>
                    <h1 className="text-2xl font-semibold break-words">{selected.title || t("untitled")}</h1>
                    <time dateTime={selected.updatedAt} className="mt-1 block text-xs text-muted-foreground">
                      {formatDateTime(selected.updatedAt, locale)}
                    </time>
                  </header>
                  <EditorShell
                    key={`${selected.id}:${revision}:read`}
                    content={selected.bodyJson}
                    editable={false}
                    capabilities={{ preset: "notes" }}
                    emptyFallback={<p className="text-sm text-muted-foreground">{t("emptyBody")}</p>}
                  />
                </article>
              ) : (
                <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
                  {/* Same type and spacing as the read view, so nothing moves when editing starts. */}
                  <header>
                    <textarea
                      // Grows with the text; `field-sizing` is not available in every browser.
                      ref={(field) => {
                        if (!field) return;
                        field.style.height = "auto";
                        field.style.height = `${field.scrollHeight}px`;
                      }}
                      aria-label={t("titleLabel")}
                      rows={1}
                      value={title}
                      onChange={(event) => edit({ title: toSingleLine(event.target.value) })}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        if (event.metaKey || event.ctrlKey) void save(true);
                        else editorRef.current?.commands.focus("start");
                      }}
                      maxLength={120}
                      placeholder={t("untitled")}
                      className="block w-full resize-none overflow-hidden bg-transparent text-2xl font-semibold break-words outline-none placeholder:text-muted-foreground/60 focus-visible:outline-none"
                    />
                    <time dateTime={selected.updatedAt} className="mt-1 block text-xs text-muted-foreground">
                      {formatDateTime(selected.updatedAt, locale)}
                    </time>
                  </header>
                  <EditorShell
                    key={`${selected.id}:${revision}:edit`}
                    content={content}
                    editable
                    capabilities={{ preset: "notes" }}
                    onReady={(editor) => {
                      editorRef.current = editor;
                    }}
                    onChange={() => {
                      if (editorRef.current) edit({ content: plainEditorJson(editorRef.current) as EditorJson });
                    }}
                    onSave={() => void save(true)}
                  />
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-5 text-sm text-muted-foreground">{t("noSelection")}</div>
        )}
      </div>
    </div>
  );
}
