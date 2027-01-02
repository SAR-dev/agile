// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDetailView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const { deleteActionItemAction, reorderActionItemAction, deleteAttachmentAction, dnd, refresh, toast } = vi.hoisted(() => ({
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
  createTicketFromActionItemAction: vi.fn(),
  deleteActionItemAction: (...args: unknown[]) => deleteActionItemAction(...args),
  recreateAgendaAction: vi.fn(),
  reorderActionItemAction: (...args: unknown[]) => reorderActionItemAction(...args),
  updateActionItemAction: vi.fn(),
  updateMeetingAction: vi.fn(),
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
vi.mock("next/navigation", () => ({ useParams: () => ({ ws: "demo" }), useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("next/link", () => ({
  // Passes the other props on, as the real Link does: menu items need their role and handlers.
  default: ({ children, href, ...props }: { children: ReactNode; href: string }) => (
    <a {...props} href={href}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/tickets/ticket-chip", () => ({ TicketChip: () => <span data-slot="ticket-chip" /> }));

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
  place: null,
  videoUrl: null,
  kind: "other",
  archivedAt: null,
  attendees: [],
  actionItemCount: 1,
  openActionItemCount: 1,
  attachmentCount: 0,
  attachments: [],
  projectKey: "ENG",
  projectName: "Engineering",
  outcomes: null,
  actionItems: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      label: "Draft notes",
      assignee: null,
      dueDate: null,
      rank: "a0",
      ticketHidden: false,
      ticket: null,
    },
  ],
  createdBy: { id: "u1", name: "Owner" },
  updatedAt: "2026-12-16T00:00:00.000Z",
};

function renderDetail(overrides: Partial<{ canEdit: boolean; canArchive: boolean; meeting: MeetingDetailView; timeZone: string }> = {}) {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={{ meetings: en.meetings, common: en.common, board: en.board, tickets: en.tickets, uploads: en.uploads }}
    >
      <MeetingDetailClient
        ws="demo"
        workspaceId="33333333-3333-4333-8333-333333333333"
        meeting={overrides.meeting ?? meeting}
        canEdit={overrides.canEdit ?? true}
        canArchive={overrides.canArchive ?? false}
        members={[{ id: "u1", name: "Owner" }]}
        spaces={[{ key: "DOCS", name: "Docs" }]}
        projects={[{ key: "ENG", name: "Engineering" }]}
        timeZone={overrides.timeZone}
      />
    </NextIntlClientProvider>,
  );
}

/** Opens the ⋯ menu for `name` (the header's when omitted). */
const openMenu = (name?: string) =>
  fireEvent.pointerDown(
    screen.getByRole("button", { name: name ? en.meetings.actionsFor.replace("{name}", name) : en.meetings.moreActions }),
    { button: 0, pointerType: "mouse" },
  );
const menuItem = (name: string) => screen.findByRole("menuitem", { name });

beforeEach(() => {
  for (const fn of [deleteActionItemAction, deleteAttachmentAction, refresh, toast.error, toast.success, toast.warning]) fn.mockReset();
});
afterEach(() => cleanup());

describe("MeetingDetailClient", () => {
  it("links to the edit page for editors, and keeps the form off the reading page", async () => {
    renderDetail();
    openMenu();
    const edit = await menuItem(en.meetings.editMeeting);
    expect(edit.getAttribute("href")).toBe(`/w/demo/meetings/${meeting.id}/edit`);
    // Editing moved to its own page: no inline form, so nothing here holds unsaved fields.
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect(screen.queryByRole("button", { name: en.meetings.saveMeeting })).toBeNull();
  });

  it("ticks open items and leaves carried ones read-only", () => {
    renderDetail();
    expect(screen.getByRole("checkbox", { name: "Done: Draft notes" })).toBeTruthy();
    cleanup();
    renderDetail({ meeting: { ...meeting, actionItems: meeting.actionItems.map((item) => ({ ...item, carriedOver: true })) } });
    expect(screen.getByText(en.meetings.carriedOver)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Done: Draft notes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Actions for Draft notes" })).toBeNull();
  });

  it("offers Create next until a follow-up exists, then opens and links it", async () => {
    renderDetail();
    openMenu();
    expect((await menuItem(en.meetings.createNext)).getAttribute("href")).toBe(`/w/demo/meetings/new?from=${meeting.id}`);
    cleanup();
    renderDetail({ meeting: { ...meeting, series: { previous: null, next: { id: "n1", title: "Next", meetingDate: "2026-12-23" } } } });
    expect(screen.getByRole("navigation", { name: en.meetings.series })).toBeTruthy();
    openMenu();
    expect((await menuItem(en.meetings.openNext)).getAttribute("href")).toBe("/w/demo/meetings/n1");
    expect(screen.queryByRole("menuitem", { name: en.meetings.createNext })).toBeNull();
  });

  it("offers no edit link to viewers or on an archived meeting", () => {
    renderDetail({ canEdit: false });
    openMenu();
    expect(screen.queryByRole("menuitem", { name: en.meetings.editMeeting })).toBeNull();
    cleanup();
    renderDetail({ meeting: { ...meeting, archivedAt: "2026-12-17T00:00:00.000Z" } });
    openMenu();
    expect(screen.queryByRole("menuitem", { name: en.meetings.editMeeting })).toBeNull();
  });

  it("deletes an open action item through its row menu, after confirming, and offers no edit controls to viewers", async () => {
    deleteActionItemAction.mockResolvedValue({ ok: true, data: meeting });
    renderDetail();
    openMenu("Draft notes");
    fireEvent.click(await menuItem(en.meetings.deleteItem));
    expect(deleteActionItemAction).not.toHaveBeenCalled();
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
    expect(screen.queryByRole("button", { name: en.meetings.actionsFor.replace("{name}", "Draft notes") })).toBeNull();
  });
  describe("drag-and-drop reorder", () => {
    const item = (id: string, label: string, rank: string, ticket: MeetingDetailView["actionItems"][number]["ticket"] = null) => ({
      id,
      label,
      assignee: null,
      dueDate: null,
      rank,
      ticketHidden: false,
      ticket,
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

    it("offers a drag handle only on open rows of an editable meeting, and keeps move actions in the menu", async () => {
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
      openMenu("Bravo");
      expect(await menuItem(en.meetings.moveUp)).toBeTruthy();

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
      expect(screen.getByText(en.tickets.dropFiles)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Actions for notes.pdf" })).toBeTruthy();
    });

    it("confirms before deleting, then removes the file and refreshes", async () => {
      deleteAttachmentAction.mockResolvedValue({ ok: true, data: { id: withFile.attachments[0]?.id } });
      renderDetail({ meeting: withFile });
      openMenu("notes.pdf");
      fireEvent.click(await menuItem(en.meetings.attachmentDelete));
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
      openMenu("notes.pdf");
      expect(screen.getByRole("menuitem", { name: en.meetings.attachmentDownload })).toBeTruthy();
      expect(screen.queryByRole("menuitem", { name: en.meetings.attachmentDelete })).toBeNull();
      expect(screen.queryByText(en.tickets.dropFiles)).toBeNull();
      expect(screen.queryByRole("button", { name: "Delete notes.pdf" })).toBeNull();
    });

    it("is read-only once the meeting is archived", () => {
      renderDetail({ meeting: { ...withFile, archivedAt: "2026-12-17T00:00:00.000Z" } });
      expect(screen.getByText("notes.pdf")).toBeTruthy();
      expect(screen.queryByText(en.tickets.dropFiles)).toBeNull();
      expect(screen.queryByRole("button", { name: "Delete notes.pdf" })).toBeNull();
    });

    it("says so when there are no files", () => {
      renderDetail();
      expect(screen.getByText(en.meetings.noAttachments)).toBeTruthy();
    });
  });

  describe("reading header", () => {
    const localDay = (offset: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    };

    it.each([
      [1, en.meetings.upcoming],
      [0, en.meetings.dateToday],
      [-1, en.meetings.past],
    ])("shows the time state for a meeting %i day(s) away", (offset, label) => {
      renderDetail({ meeting: { ...meeting, meetingDate: localDay(offset), startsAt: null, archivedAt: null } });
      expect(screen.getByText(label)).toBeTruthy();
    });

    it("shows the start time in the viewer's saved time zone", () => {
      const timed = { ...meeting, meetingDate: "2026-12-16", startsAt: "2026-12-16T15:00:00.000Z", durationMinutes: 30 };
      renderDetail({ meeting: timed, timeZone: "Asia/Tokyo" });
      expect(screen.getByText(/12:00 AM/)).toBeTruthy();
      cleanup();
      renderDetail({ meeting: timed, timeZone: "UTC" });
      expect(screen.getByText(/03:00 PM/)).toBeTruthy();
    });

    it("copies title, time, place and link with Copy invite details", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      renderDetail({
        meeting: { ...meeting, startsAt: "2026-12-16T15:00:00.000Z", location: "Room 4B", videoUrl: "https://meet.google.com/abc" },
        timeZone: "UTC",
      });
      await act(async () => {
        openMenu();
        fireEvent.click(await menuItem(en.meetings.copyInvite));
      });
      expect(writeText).toHaveBeenCalledWith(["Sprint planning", "Dec 16 03:00 PM", "Room 4B", "https://meet.google.com/abc"].join("\n"));
    });

    it("shows Archived for an archived meeting", () => {
      renderDetail({ meeting: { ...meeting, archivedAt: "2026-12-17T00:00:00.000Z" } });
      expect(screen.getAllByText(en.meetings.archived).length).toBeGreaterThan(0);
    });

    it("labels the Join button by provider and hides it without a link", () => {
      renderDetail({ meeting: { ...meeting, videoUrl: "https://us02web.zoom.us/j/123" } });
      expect(screen.getByRole("link", { name: en.meetings.joinZoom }).getAttribute("href")).toBe("https://us02web.zoom.us/j/123");
      cleanup();
      renderDetail({ meeting: { ...meeting, videoUrl: "https://meet.google.com/abc" } });
      expect(screen.getByRole("link", { name: en.meetings.joinGoogleMeet })).toBeTruthy();
      cleanup();
      renderDetail();
      expect(screen.queryByRole("link", { name: en.meetings.joinMeeting })).toBeNull();
    });

    it("keeps archive and restore in the overflow menu", async () => {
      renderDetail({ canArchive: true });
      fireEvent.pointerDown(screen.getByRole("button", { name: en.meetings.moreActions }), { button: 0, pointerType: "mouse" });
      expect(await screen.findByText(en.meetings.archiveMeeting)).toBeTruthy();
      cleanup();
      renderDetail({ canArchive: true, meeting: { ...meeting, archivedAt: "2026-12-17T00:00:00.000Z" } });
      fireEvent.pointerDown(screen.getByRole("button", { name: en.meetings.moreActions }), { button: 0, pointerType: "mouse" });
      expect(await screen.findByText(en.meetings.restoreMeeting)).toBeTruthy();
    });
  });

  describe("outcomes", () => {
    const withOutcomes: MeetingDetailView = { ...meeting, outcomes: "Shipped the checkout" };

    it("reads outcomes and opens an inline editor for editors", async () => {
      renderDetail({ meeting: withOutcomes });
      expect(screen.getByText("Shipped the checkout")).toBeTruthy();
      openMenu(en.meetings.outcomes);
      fireEvent.click(await menuItem(en.meetings.editOutcomes));
      expect(screen.getByRole("textbox", { name: en.meetings.outcomes })).toBeTruthy();
      expect(screen.getByRole("button", { name: en.meetings.saveOutcomes })).toBeTruthy();
    });

    it("never offers the editor to viewers", () => {
      renderDetail({ meeting: withOutcomes, canEdit: false });
      expect(screen.getByText("Shipped the checkout")).toBeTruthy();
      expect(screen.queryByRole("button", { name: en.meetings.actionsFor.replace("{name}", en.meetings.outcomes) })).toBeNull();
    });
  });
});
