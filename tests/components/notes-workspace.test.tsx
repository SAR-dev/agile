// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotesWorkspace } from "@/components/notes/notes-workspace";
import type { EditorJson } from "@/lib/editor/validate-content";
import type { NoteView } from "@/lib/notes/service";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  get: vi.fn(),
  list: vi.fn(),
  reorder: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/notes", () => ({
  createNoteAction: (input: unknown) => mocks.create(input),
  updateNoteAction: (input: unknown) => mocks.update(input),
  deleteNoteAction: (input: unknown) => mocks.remove(input),
  getNoteAction: (input: unknown) => mocks.get(input),
  listNotesAction: (input: unknown) => mocks.list(input),
  reorderNoteAction: (input: unknown) => mocks.reorder(input),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const doc = (text: string): EditorJson => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const note = (id: string, title: string, overrides: Partial<NoteView> = {}): NoteView => ({
  id,
  title,
  bodyJson: doc(`${title} body`),
  bodyText: `${title} body`,
  rank: "a0",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
  ...overrides,
});

const ui = (props: Partial<React.ComponentProps<typeof NotesWorkspace>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ notes: en.notes, common: en.common, board: en.board, editor: en.editor, ai: en.ai }}>
      <NotesWorkspace
        initialNotes={[note("n1", "First"), note("n2", "Second")]}
        initialNote={null}
        initialCursor={null}
        openedFromUrl={false}
        {...props}
      />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  mocks.create.mockResolvedValue({ ok: true, data: note("n9", "") });
  mocks.update.mockResolvedValue({ ok: true, data: note("n1", "Renamed", { updatedAt: "2026-01-03T00:00:00Z" }) });
  mocks.remove.mockResolvedValue({ ok: true, data: {} });
  mocks.get.mockResolvedValue({ ok: true, data: note("n1", "First", { updatedAt: "2026-01-05T00:00:00Z" }) });
  mocks.list.mockResolvedValue({ ok: true, data: { items: [note("n7", "Found note")], nextCursor: null } });
  mocks.reorder.mockResolvedValue({ ok: true, data: note("n2", "Second") });
});

afterEach(() => cleanup());

describe("NotesWorkspace", () => {
  it("lists notes and shows the empty state when there are none", async () => {
    ui({ initialNotes: [] });
    expect(await screen.findByText(en.notes.empty)).toBeTruthy();
  });

  it("opens the initial note in read mode", async () => {
    ui({ initialNote: note("n1", "First") });
    expect(await screen.findByRole("heading", { name: "First" })).toBeTruthy();
    expect(screen.getByRole("button", { name: new RegExp(en.notes.edit) })).toBeTruthy();
  });

  it("switches notes when another row is picked", async () => {
    ui({ initialNote: note("n1", "First") });
    fireEvent.click(await screen.findByRole("button", { name: /^Second/ }));
    expect(await screen.findByRole("heading", { name: "Second" })).toBeTruthy();
  });

  it("edits the title, saves, and returns to reading", async () => {
    ui({ initialNote: note("n1", "First") });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(en.notes.edit) }));
    const titleBox = await screen.findByLabelText(en.notes.titleLabel);
    fireEvent.change(titleBox, { target: { value: "Renamed" } });
    await waitFor(() => expect(screen.getByRole("button", { name: en.notes.save })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: en.notes.save }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({ noteId: "n1", title: "Renamed", expectedUpdatedAt: "2026-01-02T00:00:00Z" }),
      ),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.notes.saved);
    expect(await screen.findByRole("heading", { name: "Renamed" })).toBeTruthy();
  });

  it("creates a new note and opens it for editing", async () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.notes.newNote }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ title: "", bodyJson: expect.anything() }));
    expect(await screen.findByLabelText(en.notes.titleLabel)).toBeTruthy();
  });

  it("reports a failed create", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: { message: "Quota" } });
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.notes.newNote }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Quota"));
  });

  it("deletes the open note after confirmation", async () => {
    ui({ initialNote: note("n1", "First") });
    fireEvent.click(await screen.findByRole("button", { name: en.notes.delete }));
    fireEvent.click(await screen.findByRole("button", { name: en.notes.delete }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ noteId: "n1" }));
    expect(screen.queryByRole("button", { name: /First/ })).toBeNull();
  });

  it("searches on the server after a pause", async () => {
    ui();
    fireEvent.change(screen.getByLabelText(en.notes.searchNotes), { target: { value: "found" } });
    expect(await screen.findByText("Found note", undefined, { timeout: 3000 })).toBeTruthy();
    expect(mocks.list).toHaveBeenCalledWith({ query: "found" });
  });

  it("loads more notes when a cursor is present", async () => {
    mocks.list.mockResolvedValueOnce({ ok: true, data: { items: [note("n3", "Third")], nextCursor: null } });
    ui({ initialCursor: "cur-1" });
    fireEvent.click(await screen.findByRole("button", { name: en.notes.loadMore }));
    expect(await screen.findByText("Third")).toBeTruthy();
    expect(mocks.list).toHaveBeenCalledWith({ cursor: "cur-1", query: undefined });
  });

  it("warns about a stale draft and can take the saved version", async () => {
    window.localStorage.setItem(
      "notes:draft:n1",
      JSON.stringify({ title: "Draft title", bodyJson: doc("draft body"), baseUpdatedAt: "2026-01-01T00:00:00Z" }),
    );
    ui({ initialNote: note("n1", "First") });
    expect(await screen.findByText(new RegExp(en.notes.conflict))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.notes.useSaved }));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith({ noteId: "n1" }));
    await waitFor(() => expect(window.localStorage.getItem("notes:draft:n1")).toBeNull());
  });

  it("discards edits through the confirmation dialog", async () => {
    ui({ initialNote: note("n1", "First") });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(en.notes.edit) }));
    const titleBox = await screen.findByLabelText(en.notes.titleLabel);
    fireEvent.change(titleBox, { target: { value: "Changed" } });
    fireEvent.click(await screen.findByRole("button", { name: en.notes.discard }));
    fireEvent.click(await screen.findByRole("button", { name: en.notes.discard }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "First" })).toBeTruthy());
  });
});
