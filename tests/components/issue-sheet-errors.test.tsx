// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { IssueViewData } from "@/lib/issues/view-data";
import en from "@/messages/en.json";

const getIssueViewAction = vi.fn();

vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: vi.fn() }));
vi.mock("@/app/actions/issues", () => ({
  getIssueViewAction: (...args: unknown[]) => getIssueViewAction(...args),
}));
vi.mock("@/components/issues/issue-view", () => ({
  IssueView: () => <div>Full issue body</div>,
}));

import { IssueSheet } from "@/components/issues/issue-sheet";

function renderSheet() {
  render(
    <NextIntlClientProvider locale="en" messages={{ issues: en.issues, common: en.common }}>
      <IssueSheet workspaceId="ws-1" issueKey="ENG-999" open onOpenChange={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

const viewData = { ws: "demo", issue: { key: "ENG-999", title: "Recovered issue" } } as unknown as IssueViewData;

beforeEach(() => {
  getIssueViewAction.mockReset();
});
afterEach(() => cleanup());

describe("IssueSheet error states", () => {
  it("not-found shows the unavailable message with Close and no Retry", async () => {
    getIssueViewAction.mockResolvedValue({
      ok: false,
      error: { code: "not_found", message: "Issue not found" },
    } satisfies ActionResult<IssueViewData>);
    renderSheet();
    expect(await screen.findByText(en.issues.issueUnavailable)).toBeTruthy();
    // no retry button for a permanently unavailable issue
    expect(screen.queryByRole("button", { name: en.issues.tryAgain })).toBeNull();
    // The sheet's own X plus the explicit Close button both dismiss.
    expect(screen.getAllByRole("button", { name: en.common.close }).length).toBeGreaterThan(0);
    expect(getIssueViewAction).toHaveBeenCalledTimes(1);
  });

  it("forbidden is treated as unavailable (no retry)", async () => {
    getIssueViewAction.mockResolvedValue({
      ok: false,
      error: { code: "forbidden", message: "Forbidden" },
    } satisfies ActionResult<IssueViewData>);
    renderSheet();
    expect(await screen.findByText(en.issues.issueUnavailable)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.issues.tryAgain })).toBeNull();
  });

  it("retryable failure shows the load-failed message and Retry recovers", async () => {
    getIssueViewAction
      .mockResolvedValueOnce({ ok: false, error: { code: "upstream", message: "boom" } } satisfies ActionResult<IssueViewData>)
      .mockResolvedValueOnce({ ok: true, data: viewData } satisfies ActionResult<IssueViewData>);
    renderSheet();
    expect(await screen.findByText(en.issues.issueLoadFailed)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.issues.tryAgain }));
    });
    expect(await screen.findByText("Full issue body")).toBeTruthy();
    expect(getIssueViewAction).toHaveBeenCalledTimes(2);
    // The header offers the full page in a new tab once the issue is loaded.
    const open = screen.getByRole("link", { name: "Open ENG-999: Recovered issue" });
    expect(open.getAttribute("href")).toBe("/w/demo/issues/ENG-999");
    expect(open.getAttribute("target")).toBe("_blank");
  });
});
