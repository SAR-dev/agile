// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingListItemView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const { listMeetingsAction, toast, push } = vi.hoisted(() => ({
  push: vi.fn(),
  listMeetingsAction: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

vi.mock("@/app/actions/meetings", () => ({
  listMeetingsAction: (...a: unknown[]) => listMeetingsAction(...a),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));

import { MeetingsClient } from "@/components/meetings/meetings-client";

const item = (id: string, title: string, meetingDate: string): MeetingListItemView => ({
  id,
  title,
  meetingDate,
  agenda: null,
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
  projectKey: null,
  projectName: null,
});

function renderList(
  upcoming: { items: MeetingListItemView[]; nextCursor: string | null },
  past = { items: [] as MeetingListItemView[], nextCursor: null as string | null },
  extra: Partial<Omit<React.ComponentProps<typeof MeetingsClient>, "projects">> = {},
) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common, filters: en.filters }}>
      <MeetingsClient
        ws="demo"
        workspaceId="33333333-3333-4333-8333-333333333333"
        projects={[{ key: "ENG", name: "ENG" }]}
        projectKey="ENG"
        upcoming={upcoming}
        past={past}
        spaces={[{ key: "DOCS", name: "Docs" }]}
        canCreate
        {...extra}
      />
    </NextIntlClientProvider>,
  );
}

/** Meeting row links only (the archived toggle is also a link). */
function meetingLinks(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="meeting-list"] a')];
}

beforeEach(() => {
  listMeetingsAction.mockReset();
  push.mockReset();
  toast.error.mockReset();
});
afterEach(() => cleanup());

describe("MeetingsClient paging", () => {
  it("renders the pages in server order and loads the next page from the cursor", async () => {
    listMeetingsAction.mockResolvedValue({ ok: true, data: { items: [item("m3", "Third", "2026-12-20")], nextCursor: null } });
    renderList({ items: [item("m1", "First", "2026-12-16"), item("m2", "Second", "2026-12-17")], nextCursor: "cursor-1" });
    expect(meetingLinks().map((a) => a.textContent)).toEqual([expect.stringContaining("First"), expect.stringContaining("Second")]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.loadMore }));
    });
    expect(listMeetingsAction).toHaveBeenCalledWith({
      workspaceId: "33333333-3333-4333-8333-333333333333",
      projectKey: "ENG",
      scope: "upcoming",
      cursor: "cursor-1",
      includeArchived: false,
    });
    expect(meetingLinks()).toHaveLength(3);
    // Last page loaded: the button goes away.
    expect(screen.queryByRole("button", { name: en.meetings.loadMore })).toBeNull();
  });

  it("does not repeat a meeting that arrives on two pages", async () => {
    listMeetingsAction.mockResolvedValue({ ok: true, data: { items: [item("m1", "First", "2026-12-16")], nextCursor: null } });
    renderList({ items: [item("m1", "First", "2026-12-16")], nextCursor: "cursor-1" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.loadMore }));
    });
    expect(meetingLinks()).toHaveLength(1);
  });

  it("keeps what is shown and says so when a page fails to load", async () => {
    listMeetingsAction.mockResolvedValue({
      ok: false,
      error: { code: "validation", message: "This page link has expired. Reload to continue." },
    });
    renderList({ items: [item("m1", "First", "2026-12-16")], nextCursor: "cursor-1" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.loadMore }));
    });
    expect(toast.error).toHaveBeenCalledWith("This page link has expired. Reload to continue.");
    expect(meetingLinks()).toHaveLength(1);
    expect(screen.getByRole("button", { name: en.meetings.loadMore })).toBeTruthy();
  });

  it("pages the past list independently of the upcoming one", async () => {
    listMeetingsAction.mockResolvedValue({ ok: true, data: { items: [item("p2", "Older", "2026-11-01")], nextCursor: null } });
    renderList(
      { items: [item("m1", "Soon", "2026-12-16")], nextCursor: null },
      { items: [item("p1", "Recent", "2026-12-01")], nextCursor: "past-cursor" },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.meetings.loadMore }));
    });
    expect(listMeetingsAction).toHaveBeenCalledWith(expect.objectContaining({ scope: "past", cursor: "past-cursor" }));
    expect(meetingLinks()).toHaveLength(3);
  });

  it("opens the new-meeting page with a plain link, not a dialog", () => {
    renderList({ items: [], nextCursor: null });
    // The empty state repeats the primary action, so both links point at the page.
    const links = screen.getAllByRole("link", { name: en.meetings.new });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.getAttribute("href")).toBe("/w/demo/meetings/new?project=ENG");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows no way to create for viewers, and a disabled button when there is no space for the agenda", () => {
    renderList({ items: [], nextCursor: null }, undefined, { canCreate: false });
    expect(screen.queryByRole("link", { name: en.meetings.new })).toBeNull();
    expect(screen.queryByRole("button", { name: en.meetings.new })).toBeNull();
    cleanup();
    renderList({ items: [], nextCursor: null }, undefined, { spaces: [] });
    expect(screen.queryByRole("link", { name: en.meetings.new })).toBeNull();
    expect((screen.getByRole("button", { name: en.meetings.new }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(en.meetings.noEditableSpace)).toBeTruthy();
  });

  it("shows the empty state only when both lists are empty", () => {
    renderList({ items: [], nextCursor: null }, undefined, { projectKey: undefined });
    expect(screen.getByText(en.meetings.empty)).toBeTruthy();
  });
});

describe("MeetingsClient filters and grouping", () => {
  it("clears the kind filter when its active chip is pressed again", () => {
    renderList({ items: [item("m1", "First", "2026-12-20")], nextCursor: null }, undefined, { kind: "retro", search: "plan" });
    fireEvent.click(
      screen.getByRole("button", {
        name: en.filters.remove.replace("{name}", en.filters.chipKind.replace("{name}", en.meetings.kind.retro)),
      }),
    );
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=plan"));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("project=ENG"));
    expect(push).not.toHaveBeenCalledWith(expect.stringContaining("kind="));
  });

  it("keeps the kind chip when only the search changes", () => {
    renderList({ items: [item("m1", "First", "2026-12-20")], nextCursor: null }, undefined, { kind: "retro" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "sync" } });
    fireEvent.submit(screen.getByRole("searchbox").closest("form") as HTMLFormElement);
    expect(push).toHaveBeenCalledWith(expect.stringContaining("kind=retro"));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=sync"));
  });

  it("shows a no-matches state with Clear filters instead of the first-run empty state", () => {
    renderList({ items: [], nextCursor: null }, undefined, { search: "zzz" });
    expect(screen.getByText(en.meetings.noMatches)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.meetings.clearFilters }));
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/\/meetings$/));
  });

  it("groups by the server's today, so Tomorrow follows the viewer's time zone", () => {
    renderList({ items: [item("m1", "Today one", "2026-12-20"), item("m2", "Next one", "2026-12-21")], nextCursor: null }, undefined, {
      today: "2026-12-20",
    });
    expect(screen.getByText(en.meetings.dateToday)).toBeTruthy();
    expect(screen.getByText(en.meetings.tomorrow)).toBeTruthy();
  });
});
