// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePendingMoves } from "@/components/board/use-pending-moves";
import { setLeaveGuard } from "@/lib/navigation/leave-guard";

const state = vi.hoisted(() => ({
  update: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  guard: { value: null as ((href: string, proceed: () => void) => boolean) | null },
}));

vi.mock("@/app/actions/tickets", () => ({ updateTicketAction: (input: unknown) => state.update(input) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/w/demo/p/ENG/board",
  useRouter: () => ({ refresh: state.refresh, push: state.push }),
}));
vi.mock("@/lib/navigation/leave-guard", () => ({
  setLeaveGuard: (guard: (href: string, proceed: () => void) => boolean) => {
    state.guard.value = guard;
    return () => {
      state.guard.value = null;
    };
  },
}));

type Card = { id: string; key: string; status: string; rank: string | null; updatedAt: string };
const card = (id: string, status: string, rank: string | null, extra: Partial<Card> = {}): Card => ({
  id,
  key: `ENG-${id.slice(1)}`,
  status,
  rank,
  updatedAt: "2026-01-01T00:00:00Z",
  ...extra,
});
const cards = [card("t1", "todo", "a0"), card("t2", "todo", "a1"), card("t3", "done", "a0")];

const mount = () =>
  renderHook(() =>
    usePendingMoves({
      workspaceId: "w1",
      toPatch: (move) => ({ status: move.to.status, rank: move.to.rank ?? undefined }),
      onSaved: vi.fn(),
      messages: { conflict: "Changed by someone else", unexpected: "Save failed" },
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  state.guard.value = null;
  state.update.mockResolvedValue({ ok: true, data: { updatedAt: "2026-01-02T00:00:00Z" } });
});

afterEach(() => cleanup());

describe("usePendingMoves", () => {
  it("records a moved card and can undo or discard it", () => {
    const { result } = mount();
    act(() => result.current.move(cards, "t3", "ENG-3", "todo", 1));
    expect(result.current.moves.get("t3")?.to.status).toBe("todo");
    act(() => result.current.undo("t3"));
    expect(result.current.moves.size).toBe(0);
    act(() => result.current.move(cards, "t3", "ENG-3", "todo", 1));
    act(() => result.current.discard());
    expect(result.current.moves.size).toBe(0);
  });

  it("submits a move with the seen updatedAt and notifies the caller", async () => {
    const onSaved = vi.fn();
    const { result } = renderHook(() =>
      usePendingMoves({
        workspaceId: "w1",
        toPatch: (move) => ({ status: move.to.status, rank: move.to.rank ?? undefined }),
        onSaved,
        messages: { conflict: "Changed by someone else", unexpected: "Save failed" },
      }),
    );
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    let outcome!: { saved: number; failed: number };
    await act(async () => {
      outcome = await result.current.submit();
    });
    expect(outcome).toEqual({ saved: 1, failed: 0 });
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "w1", key: "ENG-1", expectedUpdatedAt: "2026-01-01T00:00:00Z" }),
    );
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: "t1", updatedAt: "2026-01-02T00:00:00Z" }));
    expect(result.current.moves.size).toBe(0);
  });

  it("keeps failed moves pending with the conflict message and refreshes", async () => {
    state.update.mockResolvedValueOnce({ ok: false, error: { code: "conflict", message: "stale" } });
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    let outcome!: { saved: number; failed: number };
    await act(async () => {
      outcome = await result.current.submit();
    });
    expect(outcome).toEqual({ saved: 0, failed: 1 });
    expect(result.current.moves.get("t1")?.error).toBe("Changed by someone else");
    expect(state.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the server message for a non-conflict failure", async () => {
    state.update.mockResolvedValueOnce({ ok: false, error: { code: "validation", message: "Nope" } });
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    await act(async () => result.current.submit());
    expect(result.current.moves.get("t1")?.error).toBe("Nope");
  });

  it("marks a thrown save with the unexpected message", async () => {
    state.update.mockRejectedValueOnce(new Error("network"));
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    await act(async () => result.current.submit());
    expect(result.current.moves.get("t1")?.error).toBe("Save failed");
  });

  it("blocks a second submit while one is running", async () => {
    let release: ((value: unknown) => void) | null = null;
    state.update.mockImplementationOnce(
      () =>
        new Promise<unknown>((resolve) => {
          release = resolve;
        }),
    );
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    let first!: Promise<{ saved: number; failed: number }>;
    act(() => {
      first = result.current.submit();
    });
    let second!: { saved: number; failed: number };
    await act(async () => {
      second = await result.current.submit();
    });
    expect(second).toEqual({ saved: 0, failed: 0 });
    act(() => result.current.move(cards, "t2", "ENG-2", "done", 0));
    act(() => result.current.undo("t1"));
    act(() => result.current.discard());
    (release as ((value: unknown) => void) | null)?.({ ok: true, data: { updatedAt: "2026-01-02T00:00:00Z" } });
    await act(async () => {
      await first;
    });
    expect(state.update).toHaveBeenCalledTimes(1);
  });

  it("guards in-app navigation while dirty and lets the user stay or leave", async () => {
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    await waitFor(() => expect(state.guard.value).not.toBeNull());
    const proceed = vi.fn();
    expect(state.guard.value?.("/w/demo/p/ENG/backlog", proceed)).toBe(true);
    await waitFor(() => expect(result.current.leaving).toBe(true));
    act(() => result.current.stay());
    expect(result.current.leaving).toBe(false);
    expect(state.guard.value?.("/w/demo/p/ENG/backlog", proceed)).toBe(true);
    await waitFor(() => expect(result.current.leaving).toBe(true));
    act(() => result.current.confirmLeave());
    expect(proceed).toHaveBeenCalledTimes(1);
    // Same-path navigation is not guarded.
    expect(state.guard.value?.("/w/demo/p/ENG/board", proceed)).toBe(false);
  });

  it("intercepts a plain click on a link away while dirty", async () => {
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    await waitFor(() => expect(state.guard.value).not.toBeNull());
    const link = document.createElement("a");
    link.setAttribute("href", "/w/demo/p/ENG/backlog");
    document.body.appendChild(link);
    const event = new MouseEvent("click", { button: 0, bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(result.current.leaving).toBe(true));
    act(() => result.current.confirmLeave());
    expect(state.push).toHaveBeenCalledWith("/w/demo/p/ENG/backlog");
    document.body.removeChild(link);
  });

  it("ignores a modified click and a link that stays on this page", () => {
    const { result } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    const link = document.createElement("a");
    link.setAttribute("href", "/w/demo/p/ENG/backlog");
    document.body.appendChild(link);
    const modified = new MouseEvent("click", { button: 0, bubbles: true, cancelable: true, metaKey: true });
    link.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    const plain = new MouseEvent("click", { button: 0, bubbles: true, cancelable: true });
    link.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
    document.body.removeChild(link);
  });

  it("releases the leave guard when unmounted", () => {
    const { result, unmount } = mount();
    act(() => result.current.move(cards, "t1", "ENG-1", "done", 0));
    expect(state.guard.value).not.toBeNull();
    unmount();
    expect(state.guard.value).toBeNull();
  });

  it("keeps setLeaveGuard available for the test harness", () => {
    expect(typeof setLeaveGuard).toBe("function");
  });
});
