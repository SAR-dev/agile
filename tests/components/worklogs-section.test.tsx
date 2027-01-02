// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorklogsSection } from "@/components/tickets/worklogs-section";
import type { WorklogView } from "@/lib/tickets/worklogs";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), refresh: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));

vi.mock("@/app/actions/tickets", () => ({
  addWorklogAction: (input: unknown) => mocks.add(input),
  deleteWorklogAction: (input: unknown) => mocks.remove(input),
}));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => mocks.refresh }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const entry = (overrides: Partial<WorklogView> = {}): WorklogView => ({
  id: "w1",
  userId: "u1",
  userName: "Ana",
  userAvatarUrl: null,
  minutes: 90,
  startedOn: "2026-01-02",
  comment: "Pairing session",
  canDelete: true,
  createdAt: "2026-01-02T10:00:00Z",
  ...overrides,
});

const ui = (props: Partial<React.ComponentProps<typeof WorklogsSection>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common }}>
      <WorklogsSection workspaceId="w1" ticketKey="ENG-1" worklogs={[entry()]} adding={false} onClose={vi.fn()} {...props} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.add.mockResolvedValue({ ok: true, data: {} });
  mocks.remove.mockResolvedValue({ ok: true, data: {} });
});

afterEach(() => cleanup());

const openForm = () => ui({ adding: true });

describe("WorklogsSection", () => {
  it("summarizes total time and lists entries", () => {
    ui({ worklogs: [entry(), entry({ id: "w2", minutes: 30, comment: "" })] });
    expect(screen.getByText(/2 entries/)).toBeTruthy();
    expect(screen.getAllByText("Ana")).toHaveLength(2);
    expect(screen.getByText("Pairing session")).toBeTruthy();
  });

  it("hides the delete button when the entry cannot be deleted", () => {
    ui({ worklogs: [entry({ canDelete: false })] });
    expect(screen.queryByRole("button", { name: en.tickets.deleteWorklog })).toBeNull();
  });

  it("deletes an entry after confirmation and refreshes", async () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.deleteWorklog }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.deleteWorklog }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", worklogId: "w1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.worklogDeleted);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a failed delete", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.deleteWorklog }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.deleteWorklog }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Locked"));
  });

  it("logs time from the inline form and closes it", async () => {
    const onClose = vi.fn();
    openForm2(onClose);
    fireEvent.change(screen.getByLabelText(en.tickets.worklogMinutes), { target: { value: "1h 30m" } });
    fireEvent.change(screen.getByLabelText(en.tickets.worklogComment), { target: { value: "Deep work" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.logTime }));
    await waitFor(() =>
      expect(mocks.add).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: "w1", key: "ENG-1", minutes: 90, comment: "Deep work" }),
      ),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.worklogAdded);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("rejects an unparseable duration inline without a server call", async () => {
    openForm2(vi.fn());
    fireEvent.change(screen.getByLabelText(en.tickets.worklogMinutes), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.logTime }));
    expect(await screen.findByText(en.tickets.worklogFormat)).toBeTruthy();
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("shows a field error from the server on the minutes input", async () => {
    mocks.add.mockResolvedValueOnce({ ok: false, error: { message: "Bad", fields: { minutes: "Too much" } } });
    openForm2(vi.fn());
    fireEvent.change(screen.getByLabelText(en.tickets.worklogMinutes), { target: { value: "45m" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.logTime }));
    expect(await screen.findByText("Too much")).toBeTruthy();
  });

  it("toasts a non-field failure from the server", async () => {
    mocks.add.mockResolvedValueOnce({ ok: false, error: { message: "Server down" } });
    openForm2(vi.fn());
    fireEvent.change(screen.getByLabelText(en.tickets.worklogMinutes), { target: { value: "45m" } });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.logTime }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Server down"));
  });

  it("renders nothing but the form when there are no entries", () => {
    ui({ worklogs: [], adding: true });
    expect(screen.queryByText(/entries/)).toBeNull();
    expect(screen.getByLabelText(en.tickets.worklogMinutes)).toBeTruthy();
  });
});

function openForm2(onClose: () => void) {
  return ui({ adding: true, onClose });
}
