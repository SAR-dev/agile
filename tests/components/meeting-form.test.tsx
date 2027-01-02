// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  emptyMeetingFormValues,
  MeetingForm,
  type MeetingFormValues,
  meetingFieldsPayload,
  toLocalInput,
} from "@/components/meetings/meeting-form";
import en from "@/messages/en.json";

const members = [{ id: "u1", name: "Owner" }];

function renderForm(props: Partial<React.ComponentProps<typeof MeetingForm>> = {}) {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common }}>
      <MeetingForm
        idPrefix="meeting"
        mode="create"
        initial={emptyMeetingFormValues("DOCS")}
        members={members}
        spaces={[{ key: "DOCS", name: "Docs" }]}
        busy={false}
        submitLabel="Create meeting"
        onSubmit={onSubmit}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return onSubmit;
}

afterEach(() => cleanup());

describe("MeetingForm", () => {
  it("keeps the submit button disabled until the meeting has a title", () => {
    const onSubmit = renderForm();
    const submit = screen.getByRole("button", { name: "Create meeting" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Planning" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "Planning", spaceKey: "DOCS", attendeeIds: [] }));
  });

  it("moves the date and the start time together, because the server derives the day from the start", () => {
    renderForm();
    const date = screen.getByLabelText("Date") as HTMLInputElement;
    fireEvent.click(screen.getByRole("checkbox", { name: en.meetings.allDay }));
    const startsAt = screen.getByLabelText("Start time") as HTMLInputElement;
    fireEvent.change(startsAt, { target: { value: "10:00" } });

    fireEvent.change(date, { target: { value: "2026-12-22" } });
    expect(startsAt.value).toBe("10:00");
  });

  it("starts all day; a start time brings a 30 minute default and can be removed again", () => {
    const onSubmit = renderForm();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Sync" } });
    const allDay = screen.getByRole("checkbox", { name: en.meetings.allDay });
    expect(screen.queryByLabelText("Start time")).toBeNull();

    fireEvent.click(allDay);
    expect((screen.getByLabelText(en.meetings.durationMinutes) as HTMLInputElement).value).toBe("30");
    fireEvent.click(allDay);
    fireEvent.click(screen.getByRole("button", { name: "Create meeting" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ startsAt: "" }));
  });

  it("fills the duration from a preset and marks it pressed", () => {
    renderForm();
    const preset = screen.getByRole("button", { name: "30 min" });
    fireEvent.click(preset);
    expect((screen.getByLabelText(en.meetings.durationMinutes) as HTMLInputElement).value).toBe("30");
    expect(preset.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "15 min" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("offers the agenda space only when creating", () => {
    renderForm();
    expect(screen.getByLabelText(en.meetings.space)).toBeTruthy();
    cleanup();
    renderForm({ mode: "edit", spaces: [] });
    expect(screen.queryByLabelText(en.meetings.space)).toBeNull();
  });

  it("warns before leaving only while edits are unsaved, covering every field", () => {
    const initial: MeetingFormValues = { ...emptyMeetingFormValues(""), title: "Weekly sync" };
    renderForm({ mode: "edit", initial, spaces: [], warnUnsaved: true, submitLabel: "Save meeting" });
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.change(screen.getByLabelText(en.meetings.location), { target: { value: "Room 4" } });
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByLabelText(en.meetings.location), { target: { value: "" } });
    expect(leave()).toBe(false);
  });
});

describe("meetingFieldsPayload", () => {
  it("trims text, turns blanks into null and sends the start as an instant", () => {
    const values: MeetingFormValues = {
      ...emptyMeetingFormValues("DOCS"),
      title: "  Retro  ",
      date: "",
      startsAt: "2026-12-20T10:00",
      duration: "45",
      location: "  ",
      videoUrl: " https://meet.example.com/abc ",
      kind: "retro",
      attendeeIds: ["u1"],
    };
    expect(meetingFieldsPayload(values)).toEqual({
      title: "Retro",
      meetingDate: undefined,
      startsAt: new Date("2026-12-20T10:00").toISOString(),
      durationMinutes: 45,
      placeId: null,
      location: null,
      videoUrl: "https://meet.example.com/abc",
      kind: "retro",
      attendeeIds: ["u1"],
      projectKey: null,
    });
  });

  it("round-trips a start time through the local input format", () => {
    const iso = new Date(2026, 11, 20, 9, 5).toISOString();
    expect(toLocalInput(iso)).toBe("2026-12-20T09:05");
    expect(toLocalInput(null)).toBe("");
  });
});
