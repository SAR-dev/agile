// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDetailView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const { updateMeetingAction, push, toast } = vi.hoisted(() => ({
  updateMeetingAction: vi.fn(),
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));

vi.mock("@/app/actions/meetings", () => ({ updateMeetingAction: (...args: unknown[]) => updateMeetingAction(...args) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("next/link", () => ({
  default: ({ children, href, onClick }: { children: ReactNode; href: string; onClick?: (event: React.MouseEvent) => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

import { MeetingEditClient } from "@/components/meetings/meeting-edit-client";

const meeting: MeetingDetailView = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Sprint planning",
  meetingDate: "2026-12-16",
  agenda: { pageId: "p1", spaceKey: "DOCS", title: "Sprint planning", canEdit: true },
  agendaState: "ok",
  startsAt: null,
  durationMinutes: null,
  location: null,
  place: null,
  videoUrl: null,
  kind: "other",
  archivedAt: null,
  attendees: [],
  actionItemCount: 0,
  openActionItemCount: 0,
  attachmentCount: 0,
  attachments: [],
  projectKey: "ENG",
  projectName: "Engineering",
  outcomes: null,
  actionItems: [],
  createdBy: { id: "u1", name: "Owner" },
  updatedAt: "2026-12-16T00:00:00.000Z",
};

const MEETING_HREF = `/w/demo/meetings/${meeting.id}`;

function renderEdit() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common }}>
      <MeetingEditClient
        ws="demo"
        workspaceId="33333333-3333-4333-8333-333333333333"
        projects={[{ key: "ENG", name: "Engineering" }]}
        meeting={meeting}
        members={[{ id: "u1", name: "Owner" }]}
      />
    </NextIntlClientProvider>,
  );
}

const saved = (extra: Record<string, unknown> = {}) => ({
  ok: true,
  data: { ...meeting, updatedAt: "2026-12-16T01:00:00.000Z", agendaSynced: true, ...extra },
});

/**
 * Clicks a link and reports whether the app held the navigation back (called preventDefault).
 * The document listener runs after React's handler and then cancels the click itself, so jsdom
 * never tries to navigate.
 */
function clickHeldBack(link: HTMLElement): boolean {
  let held = false;
  const probe = (event: Event) => {
    held = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener("click", probe, { once: true });
  fireEvent.click(link);
  document.removeEventListener("click", probe);
  return held;
}

const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: en.meetings.saveMeeting }));
  });

beforeEach(() => {
  for (const fn of [updateMeetingAction, push, toast.error, toast.success, toast.warning]) fn.mockReset();
});
afterEach(() => cleanup());

describe("MeetingEditClient", () => {
  it("saves with the opened version and returns to the meeting", async () => {
    updateMeetingAction.mockResolvedValue(saved());
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await save();
    expect(updateMeetingAction).toHaveBeenCalledWith(
      expect.objectContaining({ meetingId: meeting.id, title: "Renamed", expectedUpdatedAt: meeting.updatedAt }),
    );
    expect(toast.success).toHaveBeenCalledWith(en.meetings.meetingUpdated);
    expect(push).toHaveBeenCalledWith(MEETING_HREF);
  });

  it("shows the localized conflict toast with a Reload action, keeps the user's text and stays on the page", async () => {
    updateMeetingAction.mockResolvedValue({ ok: false, error: { code: "conflict", message: "raw server text" } });
    renderEdit();
    const title = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(title, { target: { value: "My careful rename" } });
    await save();

    expect(toast.error).toHaveBeenCalledTimes(1);
    const [message, options] = toast.error.mock.calls[0] as [string, { action: { label: string } }];
    expect(message).toBe(en.meetings.conflict);
    expect(options.action.label).toBe(en.meetings.reload);
    expect(title.value).toBe("My careful rename");
    expect(toast.success).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    // The form is usable again for a retry.
    expect((screen.getByRole("button", { name: en.meetings.saveMeeting }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows other server errors as given (they arrive already translated)", async () => {
    updateMeetingAction.mockResolvedValue({ ok: false, error: { code: "validation", message: "Attendees must be members" } });
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await save();
    expect(toast.error).toHaveBeenCalledWith("Attendees must be members");
    expect(push).not.toHaveBeenCalled();
  });

  it("says so when the save fails outright", async () => {
    updateMeetingAction.mockRejectedValue(new Error("offline"));
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await save();
    expect(toast.error).toHaveBeenCalledWith(en.meetings.saveFailed);
    expect(push).not.toHaveBeenCalled();
  });

  it("warns when the agenda page did not follow the save, and stays quiet when it did", async () => {
    updateMeetingAction.mockResolvedValueOnce(saved({ agendaSynced: false }));
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    await save();
    expect(toast.warning).toHaveBeenCalledWith(en.meetings.agendaNotSynced);
    expect(push).toHaveBeenCalledWith(MEETING_HREF);

    cleanup();
    toast.warning.mockReset();
    updateMeetingAction.mockResolvedValueOnce(saved());
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed again" } });
    await save();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("does not save twice while the navigation after a save is running", async () => {
    updateMeetingAction.mockResolvedValue(saved());
    renderEdit();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Once" } });
    await save();
    expect((screen.getByRole("button", { name: en.meetings.saveMeeting }) as HTMLButtonElement).disabled).toBe(true);
    await save();
    expect(updateMeetingAction).toHaveBeenCalledTimes(1);
  });

  it("warns before leaving the browser page only while there are unsaved edits", () => {
    renderEdit();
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

  it("covers every field in the unsaved-changes warning, not just title, date and attendees", () => {
    renderEdit();
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    fireEvent.change(screen.getByLabelText(en.meetings.location), { target: { value: "Room 4" } });
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByLabelText(en.meetings.location), { target: { value: "" } });
    expect(leave()).toBe(false);
    fireEvent.change(screen.getByLabelText(en.meetings.videoUrl), { target: { value: "https://meet.example.com/a" } });
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByLabelText(en.meetings.videoUrl), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(en.meetings.kind.label), { target: { value: "retro" } });
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByLabelText(en.meetings.kind.label), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText(en.meetings.durationMinutes), { target: { value: "30" } });
    expect(leave()).toBe(true);
  });

  it("cancels straight back to the meeting when nothing changed, and asks first when something did", () => {
    renderEdit();
    const cancel = screen.getByRole("link", { name: en.common.cancel });
    expect(cancel.getAttribute("href")).toBe(MEETING_HREF);
    // Clean form: the click is left alone, so the link navigates.
    expect(clickHeldBack(cancel)).toBe(false);
    expect(screen.queryByText(en.meetings.discardTitle)).toBeNull();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Edited" } });
    // Dirty form: the navigation is held back and the confirmation opens.
    expect(clickHeldBack(cancel)).toBe(true);
    expect(screen.getByText(en.meetings.discardTitle)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.meetings.discardConfirm }).getAttribute("href")).toBe(MEETING_HREF);
    fireEvent.click(screen.getByRole("button", { name: en.meetings.keepEditing }));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Edited");
  });
});
