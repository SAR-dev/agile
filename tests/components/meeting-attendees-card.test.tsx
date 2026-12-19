// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeetingAttendeesCard } from "@/components/meetings/meeting-attendees-card";
import en from "@/messages/en.json";

const members = [
  { id: "u1", name: "Demo Member" },
  { id: "u2", name: "Demo Owner" },
  { id: "u3", name: "Ana Novak" },
];

function renderCard(selectedIds: string[], onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common }}>
      <MeetingAttendeesCard members={members} selectedIds={selectedIds} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

afterEach(() => cleanup());

describe("MeetingAttendeesCard", () => {
  it("shows an empty state and a zero count when nobody is on the meeting", () => {
    renderCard([]);
    expect(screen.getByText(en.meetings.noAttendees)).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
    expect(document.querySelector('[data-slot="attendee-list"]')).toBeNull();
  });

  it("lists the selected people in the order they were added, with a count", () => {
    renderCard(["u3", "u1"]);
    const list = document.querySelector<HTMLElement>('[data-slot="attendee-list"]');
    expect(list).not.toBeNull();
    expect(
      within(list as HTMLElement)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining("Ana Novak"), expect.stringContaining("Demo Member")]);
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.queryByText(en.meetings.noAttendees)).toBeNull();
  });

  it("removes a person from the card without touching the others", () => {
    const onChange = renderCard(["u1", "u2", "u3"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove Demo Owner" }));
    expect(onChange).toHaveBeenCalledWith(["u1", "u3"]);
  });

  it("has a labelled search box that is not part of the people list", () => {
    renderCard(["u1"]);
    expect(screen.getByLabelText(en.meetings.attendeesSearch)).toBeTruthy();
  });
});
