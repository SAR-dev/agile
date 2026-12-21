// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkIssueForm } from "@/components/issues/link-issue-form";
import type { LinkableIssue } from "@/lib/issues/types";
import en from "@/messages/en.json";

afterEach(cleanup);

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

/** Results are collapsed until the search is in use, so focus the field after mounting. */
const renderFocused = (node: React.ReactNode) => {
  const view = render(node);
  fireEvent.focus(screen.getByLabelText(en.issues.searchIssues));
  return view;
};

describe("LinkIssueForm", () => {
  it("says nothing about empty results until the first search has answered", async () => {
    let resolve: (value: LinkableIssue[]) => void = () => undefined;
    const searchIssues = vi.fn(() => new Promise<LinkableIssue[]>((done) => (resolve = done)));
    renderFocused(withIntl(<LinkIssueForm searchIssues={searchIssues} />));
    expect(screen.queryByText(en.issues.noIssuesFound)).toBeNull();
    await waitFor(() => expect(searchIssues).toHaveBeenCalled());
    resolve([issue(1, "Alpha")]);
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
  });

  it("holds the first search back until it is enabled", async () => {
    const searchIssues = vi.fn(async () => [issue(1, "Alpha")]);
    const { rerender } = renderFocused(withIntl(<LinkIssueForm enabled={false} searchIssues={searchIssues} />));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searchIssues).not.toHaveBeenCalled();
    rerender(withIntl(<LinkIssueForm enabled searchIssues={searchIssues} />));
    fireEvent.focus(screen.getByLabelText(en.issues.searchIssues));
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
    expect(searchIssues).toHaveBeenCalledTimes(1);
  });

  it("keeps only options inside the listbox", async () => {
    renderFocused(withIntl(<LinkIssueForm searchIssues={async () => [issue(1, "Alpha"), issue(2, "Beta")]} />));
    await screen.findAllByRole("option");
    const list = screen.getByRole("listbox");
    expect(Array.from(list.children).every((child) => child.getAttribute("role") === "option")).toBe(true);
  });

  it("hides excluded issues, such as the issue itself", async () => {
    renderFocused(
      withIntl(
        <LinkIssueForm exclude={(candidate) => candidate.id === "id-1"} searchIssues={async () => [issue(1, "Self"), issue(2, "Other")]} />,
      ),
    );
    expect(await screen.findByRole("option", { name: /Other/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Self/ })).toBeNull();
  });

  it("keeps the chosen issue when a later search does not return it", async () => {
    const searchIssues = vi.fn(async (query: string) => (query ? [issue(2, "Beta")] : [issue(1, "Alpha")]));
    renderFocused(withIntl(<LinkIssueForm searchIssues={searchIssues} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.change(screen.getByLabelText(en.issues.searchIssues), { target: { value: "beta" } });
    await screen.findByRole("option", { name: /Beta/ });
    const alpha = screen.getByRole("option", { name: /Alpha/ });
    expect(alpha.getAttribute("aria-selected")).toBe("true");
    expect((screen.getByRole("button", { name: en.issues.linkIssue }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("moves the active option with the arrow keys and picks it with Enter", async () => {
    renderFocused(withIntl(<LinkIssueForm searchIssues={async () => [issue(1, "Alpha"), issue(2, "Beta")]} />));
    await screen.findAllByRole("option");
    const input = screen.getByLabelText(en.issues.searchIssues);
    const options = () => screen.getAllByRole("option");
    input.focus();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options()[1]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(options()[0]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(options()[0]?.getAttribute("aria-selected")).toBe("true");
    // Focus never leaves the field: the active option is announced, not focused.
    expect(document.activeElement).toBe(input);
  });

  it("links the chosen issue with the default relation and reports done", async () => {
    const onLink = vi.fn(async () => true);
    const onDone = vi.fn();
    renderFocused(withIntl(<LinkIssueForm searchIssues={async () => [issue(1, "Alpha")]} onLink={onLink} onDone={onDone} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.click(screen.getByRole("button", { name: en.issues.linkIssue }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onLink).toHaveBeenCalledWith(expect.objectContaining({ id: "id-1" }), "relates to");
  });

  it("stays open with the choice intact when linking fails", async () => {
    const onDone = vi.fn();
    renderFocused(withIntl(<LinkIssueForm searchIssues={async () => [issue(1, "Alpha")]} onLink={async () => false} onDone={onDone} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.click(screen.getByRole("button", { name: en.issues.linkIssue }));
    await waitFor(() => expect((screen.getByRole("button", { name: en.issues.linkIssue }) as HTMLButtonElement).disabled).toBe(false));
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: /Alpha/ }).getAttribute("aria-selected")).toBe("true");
  });
});
