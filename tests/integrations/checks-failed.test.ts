import { describe, expect, it } from "vitest";
import { normalizeEvent } from "@/lib/integrations/normalize";

describe("checks-failed normalization", () => {
  it("emits a detail-only PR link (state null) when the check_run names the PR", () => {
    const event = normalizeEvent("github", {
      action: "completed",
      repository: { full_name: "acme/app" },
      check_run: {
        conclusion: "failure",
        pull_requests: [{ id: 777, number: 12, html_url: "https://github.com/acme/app/pull/12", head: { ref: "ENG-42-fix" } }],
        check_suite: { head_branch: "ENG-42-fix" },
      },
    });
    expect(event?.action).toBe("checks_failed");
    expect(event?.devLinks).toEqual([
      expect.objectContaining({
        kind: "pr",
        externalId: "777",
        ticketKey: "ENG-42",
        state: null,
        detail: expect.objectContaining({ checks: "failed", number: 12 }),
      }),
    ]);
  });

  it("falls back to the repo#number external id and emits no link when the PR has neither id nor number", () => {
    const withNumber = normalizeEvent("github", {
      action: "completed",
      repository: { full_name: "acme/app" },
      check_run: { conclusion: "failure", pull_requests: [{ number: 3, head: { ref: "ENG-13-x" } }] },
    });
    expect(withNumber?.devLinks[0]?.externalId).toBe("acme/app#3");

    // Fresh PR events carry checks:"pending" so merged detail clears a stale failure badge.
    const opened = normalizeEvent("github", {
      action: "opened",
      repository: { full_name: "acme/app" },
      pull_request: { id: 777, number: 12, title: "Fix ENG-42", state: "open", head: { ref: "ENG-42-fix" }, user: { login: "ana" } },
    });
    expect(opened?.devLinks[0]?.detail).toMatchObject({ checks: "pending" });

    const anonymous = normalizeEvent("github", {
      action: "completed",
      check_run: { conclusion: "failure", pull_requests: [{ title: "WIP ENG-12", head: { ref: "wip" } }] },
    });
    expect(anonymous).toMatchObject({ action: "checks_failed", ticketKeys: ["ENG-12"], devLinks: [] });
  });
});
