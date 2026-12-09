import { describe, expect, it } from "vitest";
import { matchUsers, normaliseEmail, summariseMatches } from "@/lib/import/users";

const existing = [
  { id: "u-owner", email: "Owner@Example.test" },
  { id: "u-dev", email: "dev@example.test" },
];

describe("import user matching", () => {
  it("matches by email case-insensitively", () => {
    const matches = matchUsers(
      [
        { externalId: "acc-1", displayName: "Owner", emailAddress: "OWNER@example.TEST" },
        { externalId: "acc-2", displayName: "Dev", emailAddress: " dev@example.test " },
      ],
      existing,
    );
    expect(matches.map((match) => (match.kind === "matched" ? match.userId : match.kind))).toEqual(["u-owner", "u-dev"]);
  });

  it("never matches on display name", () => {
    const [match] = matchUsers([{ externalId: "acc-3", displayName: "Owner" }], existing);
    expect(match?.kind).toBe("missing-email");
  });

  it("reports users without an email and users that do not exist", () => {
    const matches = matchUsers(
      [
        { externalId: "acc-1", displayName: "No email" },
        { externalId: "acc-2", displayName: "Stranger", emailAddress: "stranger@example.test" },
      ],
      existing,
    );
    expect(matches.map((match) => match.kind)).toEqual(["missing-email", "unmatched"]);
    expect(summariseMatches(matches)).toEqual({ total: 2, matched: 0, missingEmail: 1, unmatched: 1 });
  });

  it("deduplicates repeated source users by external id", () => {
    const matches = matchUsers(
      [
        { externalId: "acc-1", displayName: "Owner", emailAddress: "owner@example.test" },
        { externalId: "acc-1", displayName: "Owner (again)", emailAddress: "owner@example.test" },
      ],
      existing,
    );
    expect(matches).toHaveLength(1);
  });

  it("normalises emails", () => {
    expect(normaliseEmail("  A@B.TEST ")).toBe("a@b.test");
    expect(normaliseEmail(undefined)).toBeNull();
    expect(normaliseEmail("")).toBeNull();
  });
});
