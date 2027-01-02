// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { NewPost } from "@/components/feedback/new-post";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  listSpaces: vi.fn(async (_input?: unknown) => ({ ok: true, data: [{ key: "DOCS", name: "Docs", access: "edit" }] })),
  createPage: vi.fn(async (_input?: unknown) => ({ ok: true, data: { id: "p1", title: "New" } })),
  createFeedback: vi.fn(async (_input?: unknown) => ({ ok: true, data: { id: "f1" } })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/w/demo",
  useParams: () => ({ ws: "demo" }),
}));
vi.mock("@/app/actions/wiki-pages", () => ({ createPageAction: (input: unknown) => mocks.createPage(input) }));
vi.mock("@/app/actions/wiki-spaces", () => ({ listSpacesAction: (input: unknown) => mocks.listSpaces(input) }));
vi.mock("@/app/actions/feedback", () => ({ createFeedbackPostAction: (input: unknown) => mocks.createFeedback(input) }));

afterEach(() => cleanup());

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("forms and dialogs", () => {
  it("submits a sprint setup form with its defaults", async () => {
    const onStart = vi.fn();
    render(
      wrap(
        <StartSprintDialog
          open
          onStart={onStart}
          defaultName="Sprint 1"
          defaultStartDate="2027-01-04"
          defaultEndDate="2027-01-18"
          defaultGoal="Ship it"
        />,
      ),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: en.board.startSprint })).toBeTruthy());
    expect((screen.getByLabelText(en.board.name) as HTMLInputElement).value).toBe("Sprint 1");
    fireEvent.click(screen.getByRole("button", { name: en.board.startSprint }));
    await waitFor(() =>
      expect(onStart).toHaveBeenCalledWith({ name: "Sprint 1", startDate: "2027-01-04", endDate: "2027-01-18", goal: "Ship it" }),
    );
  });

  it("opens the new feedback post form from the page header", async () => {
    render(wrap(<NewPost title={en.feedback.title} meta={en.feedback.meta} limits={{ maxFiles: 3, maxBytes: 1024 * 1024 }} />));
    fireEvent.click(screen.getByRole("button", { name: en.feedback.newPost }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText(en.feedback.privacyNotice)).toBeTruthy();
  });
});
