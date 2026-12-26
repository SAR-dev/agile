import { describe, expect, it } from "vitest";
import { actorIdOf } from "@/lib/automations/actor";

describe("actorIdOf", () => {
  it("prefers the chosen actor", () => {
    expect(actorIdOf({ actorId: "a", createdBy: "c" })).toBe("a");
  });
  it("falls back to the creator", () => {
    expect(actorIdOf({ actorId: null, createdBy: "c" })).toBe("c");
    expect(actorIdOf({ createdBy: "c" })).toBe("c");
  });
});
