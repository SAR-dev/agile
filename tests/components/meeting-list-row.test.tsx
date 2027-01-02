// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import type * as React from "react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeetingRow } from "@/components/meetings/meeting-list-row";
import type { MeetingListItemView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const meeting: MeetingListItemView = {
  id: "m1",
  title: "Sprint planning",
  meetingDate: "2026-12-19",
  agenda: null,
  agendaState: "ok",
  startsAt: "2026-12-19T15:00:00.000Z",
  durationMinutes: 60,
  location: null,
  place: null,
  videoUrl: "https://meet.google.com/abc",
  kind: "planning",
  archivedAt: null,
  attendees: ["a", "b", "c", "d", "e"].map((id) => ({ id, name: `Person ${id}` })),
  actionItemCount: 4,
  openActionItemCount: 1,
  attachmentCount: 2,
  projectKey: null,
  projectName: null,
};

function Row(props: Partial<React.ComponentProps<typeof MeetingRow>> & { item?: MeetingListItemView }) {
  const t = useTranslations("meetings");
  return (
    <ul>
      <MeetingRow meeting={props.item ?? meeting} href="/w/demo/meetings/m1" locale="en" t={t} {...props} />
    </ul>
  );
}

function renderRow(props: Parameters<typeof Row>[0] = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings }}>
      <Row {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(() => cleanup());

describe("MeetingRow", () => {
  it("is one link to the meeting", () => {
    renderRow();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/w/demo/meetings/m1");
  });

  it("shows the time in the given zone, or All day without a start", () => {
    renderRow({ timeZone: "Asia/Tokyo" });
    expect(screen.getByText("12:00 AM")).toBeTruthy();
    cleanup();
    renderRow({ item: { ...meeting, startsAt: null } });
    expect(screen.getByText(en.meetings.allDay)).toBeTruthy();
  });

  it("stacks three avatars with a +N for the rest, and shows done over total", () => {
    renderRow({ timeZone: "UTC" });
    expect(screen.getByText("+2")).toBeTruthy();
    expect(screen.getByText("3/4")).toBeTruthy();
  });

  it("marks the live link and files, and leaves the type off for other", () => {
    renderRow();
    expect(screen.getByLabelText(en.meetings.videoUrl)).toBeTruthy();
    expect(screen.getByLabelText(en.meetings.attachments)).toBeTruthy();
    expect(screen.getByText(en.meetings.kind.planning)).toBeTruthy();
    cleanup();
    renderRow({
      item: { ...meeting, kind: "other", videoUrl: null, attachmentCount: 0, attendees: [], actionItemCount: 0, openActionItemCount: 0 },
    });
    expect(screen.queryByLabelText(en.meetings.videoUrl)).toBeNull();
    expect(screen.queryByText(en.meetings.kind.other)).toBeNull();
  });

  it("lets the showcase take over the click", () => {
    const onNavigate = vi.fn();
    renderRow({ onNavigate });
    fireEvent.click(screen.getByRole("link"));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
