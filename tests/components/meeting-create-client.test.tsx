// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";

const { createMeetingAction, push, toast } = vi.hoisted(() => ({
  createMeetingAction: vi.fn(),
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

vi.mock("@/app/actions/meetings", () => ({ createMeetingAction: (...args: unknown[]) => createMeetingAction(...args) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }), useParams: () => ({ ws: "demo" }) }));
vi.mock("next/link", () => ({
  default: ({ children, href, onClick }: { children: ReactNode; href: string; onClick?: (event: React.MouseEvent) => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

import { MeetingCreateClient } from "@/components/meetings/meeting-create-client";

const WORKSPACE_ID = "33333333-3333-4333-8333-333333333333";

function renderCreate() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, common: en.common }}>
      <MeetingCreateClient
        ws="demo"
        workspaceId={WORKSPACE_ID}
        defaultProjectKey="ENG"
        projects={[{ key: "ENG", name: "Engineering" }]}
        today="2026-12-19"
        spaces={[
          { key: "DOCS", name: "Docs" },
          { key: "ENG", name: "Engineering" },
        ]}
        members={[{ id: "u1", name: "Owner" }]}
        creatorId="u1"
      />
    </NextIntlClientProvider>,
  );
}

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

const create = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: en.meetings.create }));
  });

beforeEach(() => {
  for (const fn of [createMeetingAction, push, toast.error, toast.success]) fn.mockReset();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("MeetingCreateClient", () => {
  it("starts on the date the server passed, the first editable space, and the creator as attendee", () => {
    renderCreate();
    expect((screen.getByLabelText(en.meetings.date) as HTMLInputElement).value).toBe("2026-12-19");
    expect((screen.getByLabelText(en.meetings.space) as HTMLSelectElement).value).toBe("DOCS");
    expect(screen.getByText("Owner")).toBeTruthy();
  });

  it("preselects the agenda space used last time", () => {
    window.localStorage.setItem(`meeting-space:${WORKSPACE_ID}`, "ENG");
    renderCreate();
    expect((screen.getByLabelText(en.meetings.space) as HTMLSelectElement).value).toBe("ENG");
  });

  it("creates the meeting in the chosen space and opens it", async () => {
    createMeetingAction.mockResolvedValue({ ok: true, data: { id: "mtg-1" } });
    renderCreate();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Weekly sync" } });
    fireEvent.change(screen.getByLabelText(en.meetings.space), { target: { value: "ENG" } });
    await create();
    expect(createMeetingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WORKSPACE_ID,
        projectKey: "ENG",
        spaceKey: "ENG",
        title: "Weekly sync",
        meetingDate: "2026-12-19",
        attendeeIds: ["u1"],
      }),
    );
    expect(toast.success).toHaveBeenCalledWith(en.meetings.created);
    expect(push).toHaveBeenCalledWith("/w/demo/meetings/mtg-1");
  });

  it("does not create a duplicate while the navigation to the new meeting is running", async () => {
    createMeetingAction.mockResolvedValue({ ok: true, data: { id: "mtg-1" } });
    renderCreate();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Weekly sync" } });
    await create();
    await create();
    expect(createMeetingAction).toHaveBeenCalledTimes(1);
  });

  it("keeps the form and can be retried after a failure", async () => {
    createMeetingAction.mockResolvedValueOnce({ ok: false, error: { code: "validation", message: "Pick a space" } });
    renderCreate();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Weekly sync" } });
    await create();
    expect(toast.error).toHaveBeenCalledWith("Pick a space");
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Weekly sync");

    createMeetingAction.mockRejectedValueOnce(new Error("offline"));
    await create();
    expect(toast.error).toHaveBeenLastCalledWith(en.meetings.createFailed);
    expect((screen.getByRole("button", { name: en.meetings.create }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says files come after the first save, and cancels back to the list", () => {
    renderCreate();
    expect(screen.getByText(en.meetings.attachmentsAfterSave)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.common.cancel }).getAttribute("href")).toBe("/w/demo/meetings");
  });

  it("asks before discarding a half-filled form, but not an untouched one", () => {
    renderCreate();
    const cancel = screen.getByRole("link", { name: en.common.cancel });
    expect(clickHeldBack(cancel)).toBe(false);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Draft" } });
    const leave = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    expect(clickHeldBack(cancel)).toBe(true);
    expect(screen.getByText(en.meetings.discardTitle)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.meetings.discardConfirm }).getAttribute("href")).toBe("/w/demo/meetings");
  });
});
