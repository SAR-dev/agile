// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineIssueSearch } from "@/components/issues/inline-issue-search";
import type { LinkableIssue } from "@/lib/issues/types";
import en from "@/messages/en.json";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/issues", () => ({ searchLinkableIssuesAction: search }));

function issue(number: number, title: string): LinkableIssue {
  return {
    id: `id-${number}`,
    projectKey: "ENG",
    number,
    title,
    status: "todo",
    statusName: "To do",
    category: "todo",
    type: "task",
    typeName: "Task",
    typeColor: "#000000",
  };
}

const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

beforeEach(() => search.mockReset());
afterEach(cleanup);

describe("InlineIssueSearch", () => {
  it("does not flash the empty message before the first response", async () => {
    search.mockResolvedValue({ ok: true, data: [issue(1, "Alpha")] });
    render(withIntl(<InlineIssueSearch workspaceId="w1" onPick={() => undefined} />));
    expect(screen.queryByText(en.editor.issueNoResults)).toBeNull();
    expect(await screen.findByRole("button", { name: /Alpha/ })).toBeTruthy();
  });

  it("shows the empty message once a search comes back with nothing", async () => {
    search.mockResolvedValue({ ok: true, data: [] });
    render(withIntl(<InlineIssueSearch workspaceId="w1" onPick={() => undefined} />));
    expect(await screen.findByText(en.editor.issueNoResults)).toBeTruthy();
  });

  it("hides excluded issues and picks the one that is clicked", async () => {
    search.mockResolvedValue({ ok: true, data: [issue(1, "Already linked"), issue(2, "Free")] });
    const onPick = vi.fn();
    render(withIntl(<InlineIssueSearch workspaceId="w1" onPick={onPick} exclude={(candidate) => candidate.id === "id-1"} />));
    fireEvent.click(await screen.findByRole("button", { name: /Free/ }));
    expect(screen.queryByRole("button", { name: /Already linked/ })).toBeNull();
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "id-2" })));
  });
});
