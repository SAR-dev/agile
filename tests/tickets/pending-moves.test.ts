import { describe, expect, it } from "vitest";
import { rankBetween } from "@/lib/rank";
import { dropIndex, moveCard, type PendingMoves, placementAt, projectCards } from "@/lib/tickets/pending-moves";

const r1 = rankBetween(null, null);
const r2 = rankBetween(r1, null);
const r3 = rankBetween(r2, null);
const card = (id: string, status: string, rank: string) => ({ id, status, rank, updatedAt: "2026-01-01T00:00:00.000Z" });
// Server order: largest rank first.
const cards = [card("a", "todo", r3), card("b", "todo", r2), card("c", "todo", r1)];
const order = (moves: PendingMoves, status = "todo") =>
  projectCards(cards, moves)
    .filter((entry) => entry.status === status)
    .map((entry) => entry.id);
const move = (moves: PendingMoves, id: string, status: string, index: number) => moveCard(cards, moves, id, `K-${id}`, status, index);

describe("pending board moves", () => {
  it("reorders in both directions without editing the loaded cards", () => {
    expect(order(move(new Map(), "a", "todo", 1))).toEqual(["b", "a", "c"]);
    expect(order(move(new Map(), "c", "todo", 0))).toEqual(["c", "a", "b"]);
    expect(cards.map((entry) => entry.rank)).toEqual([r3, r2, r1]);
  });

  it("removes the change when a card goes back where it was", () => {
    const moved = move(new Map(), "b", "doing", 0);
    expect(order(moved, "doing")).toEqual(["b"]);
    expect(move(moved, "b", "todo", 1).size).toBe(0);
    expect(move(new Map(), "b", "todo", 1).size).toBe(0);
  });

  it("keeps the first saved position and marker across several moves", () => {
    const once = move(new Map(), "a", "doing", 0);
    const refreshed = cards.map((entry) => ({ ...entry, updatedAt: "2026-02-02T00:00:00.000Z" }));
    const twice = moveCard(refreshed, once, "a", "K-a", "done", 0);
    expect(twice.get("a")?.from).toEqual({ status: "todo", rank: r3 });
    expect(twice.get("a")?.updatedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("never reuses the saved rank of a moved card", () => {
    const first = move(new Map(), "b", "doing", 0);
    const second = move(first, "c", "todo", 0);
    const third = move(second, "c", "todo", 1);
    const ranks = [r3, r2, third.get("c")?.to.rank ?? r1];
    expect(new Set(ranks).size).toBe(3);
  });

  it("previews a card in another column", () => {
    const preview = { id: "a", ...placementAt(cards, new Map(), "a", "doing", 0) };
    expect(projectCards(cards, new Map(), preview).find((entry) => entry.id === "a")?.status).toBe("doing");
  });

  it("works out the drop index", () => {
    expect(dropIndex(["a", "b", "c"], "a", "c", false)).toBe(2);
    expect(dropIndex(["a", "b"], "x", "b", false)).toBe(1);
    expect(dropIndex(["a", "b"], "x", "b", true)).toBe(2);
    expect(dropIndex(["a", "b"], "x", "todo", false)).toBe(2);
    expect(dropIndex(["a", "b"], "a", "todo", false)).toBe(0);
  });
});
