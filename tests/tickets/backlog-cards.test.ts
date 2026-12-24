import { describe, expect, it } from "vitest";
import { rankBetween } from "@/lib/rank";
import { sectionOf, sprintOf, toCard } from "@/lib/tickets/backlog-cards";
import { applySaved, dropIndex, moveCard, type PendingMoves, projectCards } from "@/lib/tickets/pending-moves";

const r1 = rankBetween(null, null);
const r2 = rankBetween(r1, null);
const r3 = rankBetween(r2, null);
const row = (id: string, rank: string) => ({ id, sprintId: null, rank, updatedAt: "2026-01-01T00:00:00.000Z" });
// Server order: largest rank first.
const cards = [row("a", r3), row("b", r2), row("c", r1)].map(toCard);
const ids = (moves: PendingMoves, section = "backlog") =>
  projectCards(cards, moves)
    .filter((card) => card.status === section)
    .map((card) => card.id);
const drop = (moves: PendingMoves, id: string, over: string, section = "backlog") =>
  moveCard(cards, moves, id, `K-${id}`, section, dropIndex(ids(moves, section), id, over, false));

describe("backlog moves", () => {
  it("maps the backlog and sprints to sections and back", () => {
    expect(sectionOf(null)).toBe("backlog");
    expect(sprintOf(sectionOf(null))).toBeNull();
    expect(sprintOf(sectionOf("s1"))).toBe("s1");
  });

  it("puts a row where it was dropped, downwards as well as upwards", () => {
    expect(ids(drop(new Map(), "a", "b"))).toEqual(["b", "a", "c"]);
    expect(ids(drop(new Map(), "a", "c"))).toEqual(["b", "c", "a"]);
    expect(ids(drop(new Map(), "c", "a"))).toEqual(["c", "a", "b"]);
  });

  it("moves into an empty sprint and drops the change on the way back", () => {
    const moved = drop(new Map(), "b", "s1", "s1");
    expect(ids(moved, "s1")).toEqual(["b"]);
    expect(moveCard(cards, moved, "b", "K-b", "backlog", 1).size).toBe(0);
  });

  it("queues a bulk move at the top of a sprint in the selected order", () => {
    let moves: PendingMoves = new Map();
    for (const [index, id] of ["a", "c"].entries()) moves = moveCard(cards, moves, id, `K-${id}`, "s1", index);
    expect(ids(moves, "s1")).toEqual(["a", "c"]);
    expect(ids(moves)).toEqual(["b"]);
  });

  it("keeps a saved row in its new place before the server list arrives", () => {
    const moves = drop(new Map(), "a", "b");
    const to = moves.get("a")?.to;
    const saved = applySaved(cards, "a", { rank: to?.rank ?? null });
    expect(saved.map((card) => card.id)).toEqual(["b", "a", "c"]);
  });

  it("sorts unranked rows first, as the server does", () => {
    expect(applySaved(cards, "c", { rank: null }).map((card) => card.id)).toEqual(["c", "a", "b"]);
  });
});
