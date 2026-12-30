// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PagePicker } from "@/components/wiki/editor/page-picker";
import type { LinkablePage } from "@/lib/wiki/page-links";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const page = (id: string, title: string, spaceKey = "DOCS"): LinkablePage => ({ id, title, spaceKey, archived: false });

const ui = (props: Partial<React.ComponentProps<typeof PagePicker>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common }}>
      <PagePicker open onOpenChange={vi.fn()} search={vi.fn(async () => [])} onPick={vi.fn()} {...props} />
    </NextIntlClientProvider>,
  );

describe("PagePicker", () => {
  it("shows search results and picks one on click", async () => {
    const onPick = vi.fn();
    const search = vi.fn(async () => [page("p1", "Welcome guide"), page("p2", "Setup", "OPS")]);
    ui({ search, onPick });
    const found = await screen.findByRole("button", { name: /Welcome guide/ });
    expect(screen.getByText(/DOCS/)).toBeTruthy();
    fireEvent.click(found);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }));
  });

  it("picks the first result on Enter", async () => {
    const onPick = vi.fn();
    ui({ search: vi.fn(async () => [page("p1", "First hit")]), onPick });
    const input = await screen.findByLabelText(en.editor.pageLinkSearchPlaceholder);
    await screen.findByRole("button", { name: /First hit/ });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }));
  });

  it("moves focus with arrow keys", async () => {
    ui({ search: vi.fn(async () => [page("p1", "Alpha"), page("p2", "Beta")]) });
    const input = await screen.findByLabelText(en.editor.pageLinkSearchPlaceholder);
    await screen.findByRole("button", { name: /Alpha/ });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Alpha"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Beta"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Alpha"));
  });

  it("shows the search failure with a retry that searches again", async () => {
    const search = vi.fn(async (query: string) => {
      if (search.mock.calls.length === 1) throw new Error("offline");
      return [page("p9", `Hit for ${query || "all"}`)];
    });
    ui({ search });
    expect(await screen.findByText(en.editor.pageLinkSearchFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.common.retry }));
    expect(await screen.findByRole("button", { name: /Hit for all/ })).toBeTruthy();
    expect(search).toHaveBeenCalledTimes(2);
  });
});
