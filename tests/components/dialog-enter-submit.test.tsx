// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaveViewDialog } from "@/app/w/[ws]/p/[key]/backlog/backlog-view-dialogs";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { isSubmitEnter } from "@/lib/client/enter-submit";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  createPage: vi.fn(),
  listSpaces: vi.fn(),
  startSprint: vi.fn(),
  invite: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));
vi.mock("@/app/actions/wiki-pages", () => ({ createPageAction: (input: unknown) => mocks.createPage(input) }));
vi.mock("@/app/actions/wiki-spaces", () => ({ listSpacesAction: (input: unknown) => mocks.listSpaces(input) }));
vi.mock("@/app/actions/invites", () => ({ inviteMembersAction: (input: unknown) => mocks.invite(input) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("isSubmitEnter", () => {
  it("ignores IME composition Enter", () => {
    expect(isSubmitEnter({ key: "Enter" })).toBe(true);
    expect(isSubmitEnter({ key: "Enter", nativeEvent: { isComposing: true } })).toBe(false);
    expect(isSubmitEnter({ key: "Enter", keyCode: 229 })).toBe(false);
    expect(isSubmitEnter({ key: "a" })).toBe(false);
  });
});

describe("Enter submits create and save dialogs", () => {
  it("submits SaveViewDialog on Enter in the name input", () => {
    const onSave = vi.fn();
    render(wrap(<SaveViewDialog open onOpenChange={vi.fn()} name="My view" onNameChange={vi.fn()} saving={false} onSave={onSave} />));
    fireEvent.keyDown(screen.getByLabelText("View name"), { key: "Enter" });
    fireEvent.submit(screen.getByLabelText("View name").closest("form") as HTMLFormElement);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("submits InviteDialog on Enter and not during IME composition", async () => {
    const onInvite = vi.fn();
    render(wrap(<InviteDialog onInvite={onInvite} />));
    fireEvent.click(screen.getByRole("button", { name: "Invite people" }));
    const input = await screen.findByLabelText("Email addresses");
    fireEvent.change(input, { target: { value: "ada@example.test" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() => expect(onInvite).toHaveBeenCalledTimes(1));
  });
});
