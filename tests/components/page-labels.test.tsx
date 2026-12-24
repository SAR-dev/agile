// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageLabels } from "@/components/wiki/page-labels";
import { MAX_PAGE_LABELS } from "@/lib/wiki/label-format";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
vi.mock("@/app/actions/wiki-pages", () => ({ addPageLabelAction: actions.add, removePageLabelAction: actions.remove }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

const props = { workspaceId: "w1", spaceKey: "ENG", pageId: "p1", base: "/w/acme/wiki/ENG" };
/** The picker trigger is the only button whose name starts with "Labels:". */
const picker = () => screen.getByRole("button", { name: /^Labels:/ });

beforeEach(() => {
  actions.add.mockReset();
  actions.remove.mockReset();
});
afterEach(cleanup);

describe("PageLabels", () => {
  it("reports the saved list after adding, so the section header can stay current", async () => {
    actions.add.mockResolvedValue({ ok: true, data: ["bug", "docs"] });
    const onLabelsChange = vi.fn();
    render(withIntl(<PageLabels {...props} labels={["bug"]} canEdit onLabelsChange={onLabelsChange} />));
    fireEvent.click(picker());
    fireEvent.change(screen.getByLabelText(en.tickets.searchLabels), { target: { value: "docs" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.createLabel.replace("{name}", "docs") }));
    await waitFor(() => expect(onLabelsChange).toHaveBeenCalledWith(["bug", "docs"]));
    expect(await screen.findByRole("link", { name: "docs" })).toBeTruthy();
  });

  it("reports the saved list after removing", async () => {
    actions.remove.mockResolvedValue({ ok: true, data: ["docs"] });
    const onLabelsChange = vi.fn();
    render(withIntl(<PageLabels {...props} labels={["bug", "docs"]} canEdit onLabelsChange={onLabelsChange} />));
    fireEvent.click(screen.getByRole("button", { name: "Remove label bug" }));
    await waitFor(() => expect(onLabelsChange).toHaveBeenCalledWith(["docs"]));
  });

  it("does not report a failed save", async () => {
    actions.add.mockResolvedValue({ ok: false, error: { message: "nope" } });
    const onLabelsChange = vi.fn();
    render(withIntl(<PageLabels {...props} labels={[]} canEdit onLabelsChange={onLabelsChange} />));
    fireEvent.click(picker());
    fireEvent.change(screen.getByLabelText(en.tickets.searchLabels), { target: { value: "docs" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.createLabel.replace("{name}", "docs") }));
    await waitFor(() => expect(actions.add).toHaveBeenCalled());
    expect(onLabelsChange).not.toHaveBeenCalled();
  });

  it("explains why the input is gone once the page is at the label limit", () => {
    const full = Array.from({ length: MAX_PAGE_LABELS }, (_, index) => `label-${index}`);
    render(withIntl(<PageLabels {...props} labels={full} canEdit />));
    expect(screen.queryByRole("button", { name: /^Labels:/ })).toBeNull();
    expect(screen.getByText(en.wikiPage.labelLimit.replace("{max}", String(MAX_PAGE_LABELS)))).toBeTruthy();
  });

  it("shows no input and no limit hint to a viewer who cannot edit", () => {
    const full = Array.from({ length: MAX_PAGE_LABELS }, (_, index) => `label-${index}`);
    render(withIntl(<PageLabels {...props} labels={full} canEdit={false} />));
    expect(screen.queryByRole("button", { name: /^Labels:/ })).toBeNull();
    expect(screen.queryByText(/up to/i)).toBeNull();
  });
});
