"use client";

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Editor } from "@tiptap/react";
import { GripVertical, Plus, Trash2 } from "lucide-react";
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
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { EditorShell } from "@/components/wiki/editor-shell";
import type { EditorJson } from "@/lib/editor/validate-content";
import { formatDate, formatDateTime } from "@/lib/format/date";
import type { NoteView } from "@/lib/notes/service";
import { cn } from "@/lib/utils";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

function draftKey(id: string) {
  return `notes:draft:${id}`;
}

function NoteRow({ note, active, locale, onSelect }: { note: NoteView; active: boolean; locale: string; onSelect: () => void }) {
  const t = useTranslations("notes");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: note.id,
    data: { title: note.title || t("untitled") },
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
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={t("dragHint")}
        className="mt-0.5 flex size-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical aria-hidden="true" className="size-4" strokeWidth={1.5} />
      </button>
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left">
        <div className="truncate text-sm font-semibold">{note.title || t("untitled")}</div>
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

export function NotesWorkspace({
  initialNotes,
  initialNote,
  initialCursor,
}: {
  initialNotes: NoteView[];
  initialNote: NoteView | null;
  initialCursor: string | null;
}) {
  const t = useTranslations("notes");
  const tCommon = useTranslations("common");
  const tDrag = useTranslations("board");
  const locale = useLocale();
  const sensors = useDragSensors();
  const listPanel = useResizableWidth("layout:notes-list-width", { defaultWidth: 280, min: 220, max: 400 });

  const [items, setItems] = React.useState(initialNotes);
  const [cursor, setCursor] = React.useState(initialCursor);
  const [selected, setSelected] = React.useState<NoteView | null>(initialNote);
  const [title, setTitle] = React.useState(initialNote?.title ?? "");
  const [content, setContent] = React.useState<EditorJson>(initialNote?.bodyJson ?? EMPTY_DOC);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const editorKey = selected?.id ?? "new";

  const select = React.useCallback(async (note: NoteView) => {
    setSelected(note);
    setTitle(note.title);
    setContent(note.bodyJson);
    setConflict(false);
    setDirty(false);
    try {
      const draft = window.localStorage.getItem(draftKey(note.id));
      if (draft) {
        const parsed = JSON.parse(draft) as { title?: string; bodyJson?: EditorJson };
        if (parsed.title !== undefined || parsed.bodyJson) {
          setTitle(parsed.title ?? note.title);
          setContent(parsed.bodyJson ?? note.bodyJson);
          setDirty(true);
        }
      }
    } catch {
      // Ignore a broken draft and show the saved note.
    }
  }, []);

  const onEditorChange = React.useCallback(() => {
    setDirty(true);
    if (!selected || !editor) return;
    try {
      window.localStorage.setItem(draftKey(selected.id), JSON.stringify({ title: titleRef.current, bodyJson: editor.getJSON() }));
    } catch {
      // Drafts are best effort.
    }
  }, [selected, editor]);

  const titleRef = React.useRef(title);
  titleRef.current = title;
  React.useEffect(() => {
    if (!selected || !dirty) return;
    try {
      window.localStorage.setItem(draftKey(selected.id), JSON.stringify({ title, bodyJson: content }));
    } catch {
      // Drafts are best effort.
    }
  }, [selected, title, content, dirty]);

  const clearDraft = React.useCallback((id: string) => {
    try {
      window.localStorage.removeItem(draftKey(id));
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const create = React.useCallback(async () => {
    const result = await createNoteAction({ title: "", bodyJson: EMPTY_DOC });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    const note = result.data;
    setItems((previous) => [note, ...previous]);
    setSelected(note);
    setTitle(note.title);
    setContent(note.bodyJson);
    setDirty(false);
    setConflict(false);
    window.history.replaceState(null, "", `/notes?note=${note.id}`);
  }, []);

  const save = React.useCallback(async () => {
    if (!selected || saving) return;
    // TipTap/ProseMirror uses null-prototype attr objects; a JSON round-trip gives
    // React's server-action serializer plain objects it can transmit faithfully.
    const bodyJson = JSON.parse(JSON.stringify(editor?.getJSON() ?? content)) as EditorJson;
    setSaving(true);
    const result = await updateNoteAction({
      noteId: selected.id,
      title,
      bodyJson,
      expectedUpdatedAt: selected.updatedAt,
    });
    setSaving(false);
    if (!result.ok) {
      if (result.error.key === "notes.changed") setConflict(true);
      toast.error(result.error.message);
      return;
    }
    const updated = result.data;
    setSelected(updated);
    setItems((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
    setContent(updated.bodyJson);
    setDirty(false);
    setConflict(false);
    clearDraft(updated.id);
    toast.success(t("saved"));
  }, [selected, saving, editor, content, title, clearDraft, t]);

  const remove = React.useCallback(async () => {
    if (!selected) return;
    const result = await deleteNoteAction({ noteId: selected.id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    clearDraft(selected.id);
    const next = items.filter((item) => item.id !== selected.id);
    setItems(next);
    setSelected(next[0] ?? null);
    if (next[0]) {
      await select(next[0]);
      window.history.replaceState(null, "", `/notes?note=${next[0].id}`);
    } else {
      setTitle("");
      setContent(EMPTY_DOC);
      setDirty(false);
      window.history.replaceState(null, "", "/notes");
    }
  }, [selected, items, select, clearDraft]);

  const reload = React.useCallback(async () => {
    if (!selected) return;
    const result = await getNoteAction({ noteId: selected.id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    await select(result.data);
    toast.success(t("reload"));
  }, [selected, select, t]);

  const loadMore = React.useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listNotesAction({ cursor });
    setLoadingMore(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setItems((previous) => [...previous, ...result.data.items]);
    setCursor(result.data.nextCursor);
  }, [cursor, loadingMore]);

  const onDragEnd = React.useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const from = items.findIndex((item) => item.id === active.id);
      const to = items.findIndex((item) => item.id === over.id);
      if (from < 0 || to < 0) return;
      const reordered = [...items];
      const [moved] = reordered.splice(from, 1);
      if (!moved) return;
      reordered.splice(to, 0, moved);
      const beforeId = to > 0 ? (reordered[to - 1]?.id ?? null) : null;
      const afterId = to < reordered.length - 1 ? (reordered[to + 1]?.id ?? null) : null;
      setItems(reordered);
      const result = await reorderNoteAction({ noteId: moved.id, beforeId, afterId });
      if (!result.ok) {
        setItems(items);
        toast.error(result.error.message);
      }
    },
    [items],
  );

  return (
    <div className="flex h-[calc(100dvh-var(--banner-height)-44px)] min-h-0 w-full">
      <div
        className={cn(
          "relative flex h-full w-full shrink-0 flex-col border-r border-border bg-sidebar md:w-[var(--sidebar-width)]",
          selected && "hidden md:flex",
        )}
        style={{ "--sidebar-width": `${listPanel.width}px` } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t("title")}</span>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t("newNote")} title={t("newNote")} onClick={() => void create()}>
            <Plus aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="px-2 py-4 text-xs text-muted-foreground">{t("empty")}</p>
          ) : (
            <DndContext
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
                      locale={locale}
                      onSelect={() => void select(note)}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          )}
          {cursor ? (
            <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" disabled={loadingMore} onClick={() => void loadMore()}>
              {t("loadMore")}
            </Button>
          ) : null}
        </div>
        <ResizeHandle label={t("resizeList")} edge="right" panel={listPanel} className="absolute inset-y-0 -right-1 z-40 hidden md:flex" />
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col", !selected && "hidden md:flex")}>
        {selected ? (
          <>
            <div className="flex items-center gap-2 border-b border-border px-5 py-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="md:hidden"
                onClick={() => {
                  setSelected(null);
                  window.history.replaceState(null, "", "/notes");
                }}
              >
                {t("title")}
              </Button>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t("privateNotice")}</span>
              {conflict ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => void reload()}>
                  {t("reload")}
                </Button>
              ) : null}
              <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void save()}>
                {t("save")}
              </Button>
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
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium">{t("titleLabel")}</span>
                  <input
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      setDirty(true);
                    }}
                    maxLength={120}
                    placeholder={t("untitled")}
                    className="h-8 w-full rounded-lg border border-border bg-card px-2.5 text-base font-semibold outline-none focus:ring-2 focus:ring-ring/40"
                  />
                </label>
                <EditorShell
                  key={editorKey}
                  content={content}
                  editable
                  variant="field"
                  capabilities={{ preset: "notes" }}
                  footerHint={t("footerHint")}
                  onReady={setEditor}
                  onChange={onEditorChange}
                  onSave={() => void save()}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-5 text-sm text-muted-foreground">{t("noSelection")}</div>
        )}
      </div>
    </div>
  );
}
