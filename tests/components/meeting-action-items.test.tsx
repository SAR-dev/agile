// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeetingActionItems } from "@/components/meetings/meeting-action-items";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

vi.mock("@/app/actions/notifications", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

function renderItems(props: Partial<Parameters<typeof MeetingActionItems>[0]> = {}) {
  const meeting = {
    id: "m1",
    actionItems: [],
  } as any;
  render(
    <NextIntlClientProvider locale="en" messages={{ meetings: en.meetings, board: en.board, common: en.common }}>
      <MeetingActionItems
        workspaceId="ws1"
        meeting={meeting}
        editable={true}
        members={[{ id: "u1", name: "Alice" }]}
        projects={[{ key: "ENG", name: "Engineering" }]}
        onMarker={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(() => cleanup());

describe("MeetingActionItems", () => {
  it("renders empty state", () => {
    renderItems();
    expect(screen.getByText(en.meetings.noActionItems)).toBeTruthy();
  });

  it("renders action items heading", () => {
    renderItems();
    expect(screen.getByRole("heading", { name: en.meetings.actionItems })).toBeTruthy();
  });

  it("renders add form when editable", () => {
    renderItems();
    expect(screen.getByPlaceholderText(en.meetings.newActionItem)).toBeTruthy();
  });

  it("hides add form when not editable", () => {
    renderItems({ editable: false });
    expect(screen.queryByPlaceholderText(en.meetings.newActionItem)).toBeNull();
  });

  it("renders in Japanese", () => {
    const meeting = { id: "m1", actionItems: [] } as any;
    render(
      <NextIntlClientProvider locale="ja" messages={{ meetings: ja.meetings, board: ja.board, common: ja.common }}>
        <MeetingActionItems workspaceId="ws1" meeting={meeting} editable={true} members={[]} projects={[]} onMarker={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(ja.meetings.noActionItems)).toBeTruthy();
  });
});
