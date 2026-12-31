// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTodoList } from "@/components/todos/use-todo-list";
import type { EditorJson } from "@/lib/editor/validate-content";
import type { TodoPage, TodoView } from "@/lib/todos/types";
import en from "@/messages/en.json";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  setDone: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@/app/actions/todos", () => ({
  createTodoAction: (input: unknown) => state.create(input),
  updateTodoAction: (input: unknown) => state.update(input),
  setTodoDoneAction: (input: unknown) => state.setDone(input),
  deleteTodoAction: (input: unknown) => state.remove(input),
  listTodosAction: (input: unknown) => state.list(input),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(state.toastInfo, { error: state.toastError, success: state.toastSuccess }),
}));

const doc: EditorJson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Buy milk" }] }] };
const todo = (id: string, createdAt: string, doneAt: string | null = null): TodoView => ({
  id,
  bodyJson: doc,
  sourceType: null,
  doneAt,
  createdAt,
});
const page = (items: TodoView[], nextCursor: string | null = null): TodoPage => ({ items, nextCursor });
const openStart = page([todo("o2", "2026-01-02T00:00:00.000001Z"), todo("o1", "2026-01-01T00:00:00.000001Z")]);
const doneStart = page([todo("d1", "2026-01-03T00:00:00.000001Z", "2026-01-04T00:00:00Z")]);
const searchItem = (id: string) => [...openStart.items, ...doneStart.items].find((item) => item.id === id);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ todos: en.todos }}>
    {children}
  </NextIntlClientProvider>
);
const mount = () => renderHook(() => useTodoList("w1", openStart, doneStart), { wrapper });

beforeEach(() => {
  vi.clearAllMocks();
  state.create.mockResolvedValue({ ok: true, data: todo("o9", "2026-01-09T00:00:00.000001Z") });
  state.update.mockImplementation(async (input: { todoId: string }) => ({
    ok: true,
    data: searchItem(input.todoId) ?? todo(input.todoId, "2026-01-01T00:00:00.000001Z"),
  }));
  state.setDone.mockResolvedValue({
    ok: true,
    data: { todo: todo("o1", "2026-01-01T00:00:00.000001Z", "2026-01-10T00:00:00Z"), alreadyOpen: false },
  });
  state.remove.mockResolvedValue({ ok: true, data: {} });
  state.list.mockResolvedValue({ ok: true, data: page([todo("o0", "2025-12-31T00:00:00.000001Z")]) });
});

afterEach(() => cleanup());

describe("useTodoList", () => {
  it("adds a new item at the top of the open list", async () => {
    const { result } = mount();
    let error: string | null | undefined;
    await act(async () => {
      error = await result.current.add(doc);
    });
    expect(error).toBeNull();
    expect(state.create).toHaveBeenCalledWith({ workspaceId: "w1", bodyJson: doc });
    expect(result.current.open.items.map((item) => item.id)).toEqual(["o9", "o2", "o1"]);
  });

  it("returns the server message when a create fails", async () => {
    state.create.mockResolvedValueOnce({ ok: false, error: { message: "Too long" } });
    const { result } = mount();
    let error: string | null | undefined;
    await act(async () => {
      error = await result.current.add(doc);
    });
    expect(error).toBe("Too long");
    expect(result.current.open.items.map((item) => item.id)).toEqual(["o2", "o1"]);
  });

  it("updates the item in whichever list holds it", async () => {
    const { result } = mount();
    let error: string | null | undefined;
    await act(async () => {
      error = await result.current.save("d1", doc);
    });
    expect(error).toBeNull();
    expect(state.update).toHaveBeenCalledWith({ workspaceId: "w1", todoId: "d1", bodyJson: doc });
    expect(result.current.done.items.find((item) => item.id === "d1")?.id).toBe("d1");
  });

  it("returns the server message when an update fails", async () => {
    state.update.mockResolvedValueOnce({ ok: false, error: { message: "Gone" } });
    const { result } = mount();
    let error: string | null | undefined;
    await act(async () => {
      error = await result.current.save("o1", doc);
    });
    expect(error).toBe("Gone");
  });

  it("moves an item to the done list and clears busy state", async () => {
    const { result } = mount();
    await act(async () => result.current.toggle("o1", true));
    expect(state.setDone).toHaveBeenCalledWith({ workspaceId: "w1", todoId: "o1", done: true });
    expect(result.current.open.items.map((item) => item.id)).not.toContain("o1");
    expect(result.current.done.items.map((item) => item.id)).toContain("o1");
    expect(result.current.busyId).toBeNull();
  });

  it("reopens an item back into the open list", async () => {
    state.setDone.mockResolvedValue({
      ok: true,
      data: { todo: todo("d1", "2026-01-03T00:00:00.000001Z"), alreadyOpen: false },
    });
    const { result } = mount();
    await act(async () => result.current.toggle("d1", false));
    expect(result.current.done.items.map((item) => item.id)).not.toContain("d1");
    expect(result.current.open.items.map((item) => item.id)).toContain("d1");
  });

  it("keeps an older moved item out of a paged list until Load more", async () => {
    const pagedDone = page([todo("p2", "2026-01-05T00:00:00.000001Z"), todo("p1", "2026-01-04T00:00:00.000001Z")], "cursor-1");
    const { result } = renderHook(() => useTodoList("w1", page([todo("o1", "2026-01-01T00:00:00.000001Z")]), pagedDone), { wrapper });
    await act(async () => result.current.toggle("o1", true));
    expect(result.current.done.items).toHaveLength(2);
  });

  it("explains when reopening is refused because the item is already open", async () => {
    state.setDone.mockResolvedValue({
      ok: true,
      data: { todo: todo("o5", "2026-01-06T00:00:00.000001Z"), alreadyOpen: true },
    });
    const { result } = mount();
    await act(async () => result.current.toggle("d1", false));
    expect(result.current.open.items.map((item) => item.id)).toContain("o5");
    expect(state.toastInfo).toHaveBeenCalledWith(en.todos.alreadyOpen);
  });

  it("toasts the server message when a toggle fails", async () => {
    state.setDone.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    const { result } = mount();
    await act(async () => result.current.toggle("o1", true));
    expect(state.toastError).toHaveBeenCalledWith("Nope");
  });

  it("toasts saveFailed when a toggle throws", async () => {
    state.setDone.mockRejectedValueOnce(new Error("network"));
    const { result } = mount();
    await act(async () => result.current.toggle("o1", true));
    expect(state.toastError).toHaveBeenCalledWith(en.todos.saveFailed);
  });

  it("removes an item from both lists and confirms", async () => {
    const { result } = mount();
    await act(async () => result.current.remove("o1"));
    expect(state.remove).toHaveBeenCalledWith({ workspaceId: "w1", todoId: "o1" });
    expect(result.current.open.items.map((item) => item.id)).not.toContain("o1");
    expect(state.toastSuccess).toHaveBeenCalledWith(en.todos.deleted);
  });

  it("toasts the server message when a delete fails", async () => {
    state.remove.mockResolvedValueOnce({ ok: false, error: { message: "Stuck" } });
    const { result } = mount();
    await act(async () => result.current.remove("o1"));
    expect(state.toastError).toHaveBeenCalledWith("Stuck");
    expect(result.current.open.items.map((item) => item.id)).toContain("o1");
  });

  it("loads more items in order and advances the cursor", async () => {
    const paged = page([todo("o2", "2026-01-02T00:00:00.000001Z")], "cursor-1");
    const { result } = renderHook(() => useTodoList("w1", paged, page([])), { wrapper });
    await act(async () => result.current.loadMore("open"));
    expect(state.list).toHaveBeenCalledWith({ workspaceId: "w1", status: "open", cursor: "cursor-1" });
    expect(result.current.open.items.map((item) => item.id)).toEqual(["o2", "o0"]);
    expect(result.current.loading).toBeNull();
  });

  it("does nothing when there is no next page", async () => {
    const { result } = mount();
    await act(async () => result.current.loadMore("open"));
    expect(state.list).not.toHaveBeenCalled();
  });

  it("toasts the server message when loading more fails", async () => {
    state.list.mockResolvedValueOnce({ ok: false, error: { message: "Offline" } });
    const paged = page([todo("o2", "2026-01-02T00:00:00.000001Z")], "cursor-1");
    const { result } = renderHook(() => useTodoList("w1", paged, page([])), { wrapper });
    await act(async () => result.current.loadMore("open"));
    expect(state.toastError).toHaveBeenCalledWith("Offline");
  });

  it("toasts loadFailed when loading more throws", async () => {
    state.list.mockRejectedValueOnce(new Error("network"));
    const paged = page([todo("o2", "2026-01-02T00:00:00.000001Z")], "cursor-1");
    const { result } = renderHook(() => useTodoList("w1", paged, page([])), { wrapper });
    await act(async () => result.current.loadMore("open"));
    expect(state.toastError).toHaveBeenCalledWith(en.todos.loadFailed);
    await waitFor(() => expect(result.current.loading).toBeNull());
  });
});
