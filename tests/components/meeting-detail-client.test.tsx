// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDetailView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const { updateMeetingAction, deleteActionItemAction, refresh, toast } = vi.hoisted(() => ({
  updateMeetingAction: vi.fn(),
  deleteActionItemAction: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));

vi.mock("@/app/actions/meetings", () => ({
  addActionItemAction: vi.fn(),
  createIssueFromActionItemAction: vi.fn(),
  deleteActionItemAction: (...args: unknown[]) => deleteActionItemAction(...args),
  recreateAgendaAction: vi.fn(),
  updateActionItemAction: vi.fn(),
  updateMeetingAction: (...args: unknown[]) => updateMeetingAction(...args),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/components/issues/issue-chip", () => ({ IssueChip: () => <span data-slot="issue-chip" /> }));

import { MeetingDetailClient } from "@/components/meetings/meeting-detail-client";

const meeting: MeetingDetailView = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Sprint planning",
  meetingDate: "2026-12-16",
  agenda: { pageId: "p1", spaceKey: "DOCS", title: "Sprint planning", canEdit: true },
  agendaState: "ok",
  startsAt: null,
  durationMinutes: null,
  location: null,
  videoUrl: null,
  kind: "other",
  archivedAt: null,
  attendees: [],
  actionItemCount: 1,
  openActionItemCount: 1,
  projectKey: "ENG",
  outcomes: null,
  actionItems: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      label: "Draft notes",
      assignee: null,
      dueDate: null,
      rank: "a0",
      issue: null,
    },
  ],
  createdBy: { id: "u1", name: "Owner" },
  updatedAt: "2026-12-16T00:00:00.000Z",
};

function renderDetail(overrides: Partial<{ canEdit: boolean }> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common }}>
      <MeetingDetailClient
        ws="demo"
        workspaceId="33333333-3333-4333-8333-333333333333"
        meeting={meeting}
        canEdit={overrides.canEdit ?? true}
        canArchive={false}
        members={[{ id: "u1", name: "Owner" }]}
        spaces={[{ key: "DOCS", name: "Docs" }]}
      />
    </NextIntlClientProvider>,
  );
}

const saved = (extra: Record<string, unknown> = {}) => ({
  ok: true,
  data: { ...meeting, updatedAt: "2026-12-16T01:00:00.000Z", agendaSynced: true, ...extra },
});

beforeEach(() => {
  for (const fn of [updateMeetingAction, deleteActionItemAction, refresh, toast.error, toast.success, toast.warning]) fn.mockReset();
});
afterEach(() => cleanup());

describe("MeetingDetailClient", () => {
  it("shows the localized conflict toast with a Reload action and keeps the user's text", async () => {
    updateMeetingAction.mockResolvedValue({ ok: false, error: { code: "conflict", message: "raw server text" } });
    renderDetail();
    const title = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(title, { target: { value: "My careful rename" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });

    expect(updateMeetingAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: "My careful rename", expectedUpdatedAt: meeting.updatedAt }),
    );
    // The catalog text, never the raw server message, and a way to recover.
    expect(toast.error).toHaveBeenCalledTimes(1);
    const [message, options] = toast.error.mock.calls[0] as [string, { action: { label: string } }];
    expect(message).toBe(en.meetings.conflict);
    expect(options.action.label).toBe(en.meetings.reload);
    // Nothing was lost and nothing claims success.
    expect(title.value).toBe("My careful rename");
    expect(toast.success).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows other server errors as given (they arrive already translated)", async () => {
    updateMeetingAction.mockResolvedValue({ ok: false, error: { code: "validation", message: "Attendees must be members" } });
    renderDetail();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });
    expect(toast.error).toHaveBeenCalledWith("Attendees must be members");
  });

  it("warns when the agenda page did not follow the save, and stays quiet when it did", async () => {
    updateMeetingAction.mockResolvedValueOnce(saved({ agendaSynced: false }));
    renderDetail();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });
    expect(toast.success).toHaveBeenCalledWith(en.meetings.meetingUpdated);
    expect(toast.warning).toHaveBeenCalledWith(en.meetings.agendaNotSynced);

    toast.warning.mockReset();
    updateMeetingAction.mockResolvedValueOnce(saved());
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed again" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("uses the marker from its own save for the next save, so a second edit is not a false conflict", async () => {
    updateMeetingAction.mockResolvedValue(saved());
    renderDetail();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "One" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Two" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
    });
    expect(updateMeetingAction.mock.calls[1]?.[0]).toMatchObject({ title: "Two", expectedUpdatedAt: "2026-12-16T01:00:00.000Z" });
  });

  it("warns before leaving only while there are unsaved edits", () => {
    renderDetail();
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Edited" } });
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: meeting.title } });
    expect(leave()).toBe(false);
  });

  it("deletes an open action item through its row button, and offers no edit controls to viewers", async () => {
    deleteActionItemAction.mockResolvedValue({ ok: true, data: meeting });
    renderDetail();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.deleteItem }));
    });
    expect(deleteActionItemAction).toHaveBeenCalledWith({
      workspaceId: "33333333-3333-4333-8333-333333333333",
      meetingId: meeting.id,
      actionItemId: "22222222-2222-4222-8222-222222222222",
    });
    expect(toast.success).toHaveBeenCalledWith(en.meetings.itemDeleted);

    cleanup();
    renderDetail({ canEdit: false });
    expect(screen.queryByRole("button", { name: en.meetings.deleteItem })).toBeNull();
    expect(screen.queryByRole("button", { name: en.meetings.editItem })).toBeNull();
    expect(screen.queryByRole("button", { name: en.meetings.saveMeeting })).toBeNull();
  });
});
