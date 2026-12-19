// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDetailView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const { updateMeetingAction, deleteActionItemAction, reorderActionItemAction, deleteAttachmentAction, dnd, refresh, toast } = vi.hoisted(() => ({
  updateMeetingAction: vi.fn(),
  deleteAttachmentAction: vi.fn(),
  deleteActionItemAction: vi.fn(),
  reorderActionItemAction: vi.fn(),
  // jsdom has no layout, so real drags cannot resolve a drop target: capture the context's handler instead.
  dnd: { onDragEnd: null as null | ((event: { active: { id: string }; over: { id: string } | null }) => void) },
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));

vi.mock("@/app/actions/meetings", () => ({
  addActionItemAction: vi.fn(),
  createIssueFromActionItemAction: vi.fn(),
  deleteActionItemAction: (...args: unknown[]) => deleteActionItemAction(...args),
  recreateAgendaAction: vi.fn(),
  reorderActionItemAction: (...args: unknown[]) => reorderActionItemAction(...args),
  updateActionItemAction: vi.fn(),
  updateMeetingAction: (...args: unknown[]) => updateMeetingAction(...args),
}));
vi.mock("@/app/actions/attachments", () => ({
  cancelUploadAction: vi.fn(),
  confirmUploadAction: vi.fn(),
  requestUploadAction: vi.fn(),
  deleteAttachmentAction: (...args: unknown[]) => deleteAttachmentAction(...args),
}));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: ({ children, onDragEnd }: { children: ReactNode; onDragEnd: typeof dnd.onDragEnd }) => {
      dnd.onDragEnd = onDragEnd;
      return <>{children}</>;
    },
  };
});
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
  attachmentCount: 0,
  attachments: [],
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

function renderDetail(overrides: Partial<{ canEdit: boolean; meeting: MeetingDetailView }> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common, board: en.board, issues: en.issues, uploads: en.uploads }}>
      <MeetingDetailClient
        ws="demo"
        workspaceId="33333333-3333-4333-8333-333333333333"
        meeting={overrides.meeting ?? meeting}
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
  for (const fn of [updateMeetingAction, deleteActionItemAction, deleteAttachmentAction, refresh, toast.error, toast.success, toast.warning]) fn.mockReset();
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
  describe("drag-and-drop reorder", () => {
    const item = (id: string, label: string, rank: string, issue: MeetingDetailView["actionItems"][number]["issue"] = null) => ({
      id,
      label,
      assignee: null,
      dueDate: null,
      rank,
      issue,
    });
    const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const three: MeetingDetailView = {
      ...meeting,
      actionItems: [item(A, "Alpha", "a0"), item(B, "Bravo", "a1"), item(C, "Charlie", "a2")],
    };
    const base = { workspaceId: "33333333-3333-4333-8333-333333333333", meetingId: meeting.id };

    beforeEach(() => {
      dnd.onDragEnd = null;
      reorderActionItemAction.mockResolvedValue({ ok: true, data: three });
    });

    it("drops below the target when moving down and above it when moving up", async () => {
      renderDetail({ meeting: three });
      await act(async () => dnd.onDragEnd?.({ active: { id: A }, over: { id: C } }));
      expect(reorderActionItemAction).toHaveBeenLastCalledWith({ ...base, actionItemId: A, afterId: C });
      // The list now reads Bravo, Charlie, Alpha (optimistic order); dropping Charlie on Bravo moves it up.
      await act(async () => dnd.onDragEnd?.({ active: { id: C }, over: { id: B } }));
      expect(reorderActionItemAction).toHaveBeenLastCalledWith({ ...base, actionItemId: C, beforeId: B });
    });

    it("ignores drops on itself or outside the list", async () => {
      reorderActionItemAction.mockClear();
      renderDetail({ meeting: three });
      await act(async () => dnd.onDragEnd?.({ active: { id: A }, over: { id: A } }));
      await act(async () => dnd.onDragEnd?.({ active: { id: A }, over: null }));
      expect(reorderActionItemAction).not.toHaveBeenCalled();
    });

    it("reverts the optimistic order and shows the error when the save fails", async () => {
      reorderActionItemAction.mockResolvedValue({ ok: false, error: { code: "validation", message: "Nope" } });
      renderDetail({ meeting: three });
      await act(async () => dnd.onDragEnd?.({ active: { id: A }, over: { id: C } }));
      expect(toast.error).toHaveBeenCalledWith("Nope");
      const labels = screen.getAllByText(/Alpha|Bravo|Charlie/).map((n) => n.textContent);
      expect(labels).toEqual(["Alpha", "Bravo", "Charlie"]);
    });

    it("offers a drag handle only on open rows of an editable meeting, and keeps the move buttons", () => {
      const converted: MeetingDetailView = {
        ...three,
        actionItems: [
          item(A, "Alpha", "a0", { projectKey: "ENG", number: 1, title: "T", category: "todo" } as never),
          item(B, "Bravo", "a1"),
        ],
      };
      renderDetail({ meeting: converted });
      expect(screen.getAllByRole("button", { name: /^Drag / })).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Drag Bravo" })).toBeTruthy();
      expect(screen.getAllByRole("button", { name: en.meetings.moveUp }).length).toBeGreaterThan(0);

      cleanup();
      renderDetail({ meeting: three, canEdit: false });
      expect(screen.queryByRole("button", { name: /^Drag / })).toBeNull();
    });
  });
  describe("attachments", () => {
    const withFile: MeetingDetailView = {
      ...meeting,
      attachmentCount: 1,
      attachments: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          name: "notes.pdf",
          sizeBytes: 2048,
          mimeType: "application/pdf",
          kind: "file",
          downloadUrl: "/api/attachments/44444444-4444-4444-8444-444444444444/download",
          uploadedBy: { id: "u1", name: "Owner" },
          createdAt: "2026-12-16T00:00:00.000Z",
        },
      ],
    };

    it("lists the files with a count and lets editors add and remove them", () => {
      renderDetail({ meeting: withFile });
      expect(screen.getByText(`${en.meetings.attachments} (1)`)).toBeTruthy();
      expect(screen.getByText("notes.pdf")).toBeTruthy();
      expect(screen.getByText(en.issues.dropFiles)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Delete notes.pdf" })).toBeTruthy();
    });

    it("confirms before deleting, then removes the file and refreshes", async () => {
      deleteAttachmentAction.mockResolvedValue({ ok: true, data: { id: withFile.attachments[0]?.id } });
      renderDetail({ meeting: withFile });
      fireEvent.click(screen.getByRole("button", { name: "Delete notes.pdf" }));
      expect(deleteAttachmentAction).not.toHaveBeenCalled();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: en.meetings.attachmentDelete }));
      });
      expect(deleteAttachmentAction).toHaveBeenCalledWith({ attachmentId: "44444444-4444-4444-8444-444444444444" });
      expect(toast.success).toHaveBeenCalledWith(en.meetings.attachmentDeleted);
      expect(refresh).toHaveBeenCalled();
    });

    it("shows viewers the files to download but no upload or delete controls", () => {
      renderDetail({ meeting: withFile, canEdit: false });
      expect(screen.getByText("notes.pdf")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Download notes.pdf" })).toBeTruthy();
      expect(screen.queryByText(en.issues.dropFiles)).toBeNull();
      expect(screen.queryByRole("button", { name: "Delete notes.pdf" })).toBeNull();
    });

    it("is read-only once the meeting is archived", () => {
      renderDetail({ meeting: { ...withFile, archivedAt: "2026-12-17T00:00:00.000Z" } });
      expect(screen.getByText("notes.pdf")).toBeTruthy();
      expect(screen.queryByText(en.issues.dropFiles)).toBeNull();
      expect(screen.queryByRole("button", { name: "Delete notes.pdf" })).toBeNull();
    });

    it("says so when there are no files", () => {
      renderDetail();
      expect(screen.getByText(en.meetings.noAttachments)).toBeTruthy();
    });
  });
});
