import { describe, expect, it } from "vitest";
import {
  type BoardViewState,
  boardViewParams,
  decodeSavedViewChips,
  encodeSavedViewChips,
  parseBoardScope,
  parseBoardViewParams,
} from "@/lib/issues/saved-view-params";

const FULL: BoardViewState = {
  scope: "backlog",
  q: "login",
  assigneeId: "11111111-1111-4111-8111-111111111111",
  label: "urgent",
  type: "bug",
  epic: "Launch epic",
  mine: true,
  blocked: true,
  groupBy: "assignee",
};

describe("saved-view params (A9)", () => {
  it("round-trips URL params", () => {
    expect(parseBoardViewParams(boardViewParams(FULL), true)).toEqual(FULL);
    expect(boardViewParams({ ...FULL, scope: "all", q: "", mine: false, blocked: false, groupBy: "none" })).toEqual({
      assignee: FULL.assigneeId,
      label: "urgent",
      type: "bug",
      epic: "Launch epic",
    });
  });

  it("defaults scope to all (historical board behaviour)", () => {
    expect(parseBoardScope(undefined, true)).toBe("all");
    expect(parseBoardScope(undefined, false)).toBe("all");
    expect(parseBoardScope("backlog", true)).toBe("backlog");
    expect(parseBoardScope("active", true)).toBe("active");
    expect(parseBoardScope("bogus", true)).toBe("all");
  });

  it("round-trips chips (text query travels separately)", () => {
    const chips = encodeSavedViewChips(FULL);
    expect(decodeSavedViewChips(chips)).toEqual({
      scope: "backlog",
      assigneeId: FULL.assigneeId,
      label: "urgent",
      type: "bug",
      epic: "Launch epic",
      mine: true,
      blocked: true,
      groupBy: "assignee",
    });
    expect(
      encodeSavedViewChips({
        ...FULL,
        scope: "active",
        mine: false,
        blocked: false,
        groupBy: "none",
        assigneeId: "",
        label: "",
        type: "",
        epic: "",
      }),
    ).toEqual(["scope:active"]);
  });
});
