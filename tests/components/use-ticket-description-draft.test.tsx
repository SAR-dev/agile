// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTicketDescriptionDraft } from "@/components/tickets/use-ticket-description-draft";
import { readDescriptionDraft, saveDescriptionDraft } from "@/lib/tickets/description";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const spies = vi.hoisted(() => ({
  update: vi.fn(),
  upload: vi.fn(),
  refresh: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));

vi.mock("@/app/actions/tickets", () => ({ updateTicketAction: (input: unknown) => spies.update(input) }));
vi.mock("@/app/actions/attachments", () => ({ deleteAttachmentAction: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/attachments/upload-client", () => ({
  namedCopy: (file: File) => file,
  screenshotFileName: () => "shot.png",
  uploadTicketFile: (input: unknown) => spies.upload(input),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: spies.refresh }) }));
vi.mock("sonner", () => ({
  toast: { error: spies.error, success: spies.success, info: spies.info, warning: spies.warning },
}));

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const ORIGINAL = doc("Original body");
const ticket = { id: "t1", updatedAt: "2026-12-26T00:00:00.000Z" } as unknown as TicketDetail;

function fakeEditor(text = "Edited body", json: unknown = doc("Edited body")) {
  const insert = vi.fn(() => ({ run: vi.fn() }));
  const chainFocus = vi.fn(() => ({ insertContent: insert }));
  return {
    isDestroyed: false,
    getText: () => text,
    getJSON: () => json,
    commands: { focus: vi.fn(), setContent: vi.fn() },
    chain: () => ({ focus: chainFocus, insertContent: insert }),
    insert,
    chainFocus,
  };
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

const mount = () =>
  renderHook(() => useTicketDescriptionDraft({ ticket, descriptionContent: ORIGINAL, workspaceId: "w1", ticketKey: "ENG-1" }), {
    wrapper,
  });

beforeEach(() => {
  window.localStorage.clear();
  for (const spy of Object.values(spies)) spy.mockReset();
  spies.update.mockResolvedValue({ ok: true, data: { updatedAt: "2026-12-26T01:00:00.000Z" } });
  spies.upload.mockResolvedValue({ downloadUrl: "/api/attachments/x/download" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useTicketDescriptionDraft", () => {
  it("restores a fresh draft into the editor and marks it dirty", () => {
    saveDescriptionDraft("t1", doc("Draft body"), ticket.updatedAt);
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    expect(editor.commands.setContent).toHaveBeenCalledWith(doc("Draft body"), { emitUpdate: false });
    expect(result.current.dirty).toBe(true);
    expect(result.current.editing).toBe(true);
    expect(result.current.draftStale).toBe(false);
    expect(spies.info).toHaveBeenCalled();
  });

  it("flags a draft written against an older version as stale", () => {
    saveDescriptionDraft("t1", doc("Draft body"), "2026-12-25T00:00:00.000Z");
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    expect(result.current.draftStale).toBe(true);
    expect(spies.warning).toHaveBeenCalled();
  });

  it("ignores a destroyed editor and leaves a clean editor untouched without a draft", () => {
    const dead = fakeEditor();
    dead.isDestroyed = true;
    const { result } = mount();
    act(() => result.current.handleEditorReady(dead as never));
    expect(dead.commands.setContent).not.toHaveBeenCalled();

    const editor = fakeEditor();
    act(() => result.current.handleEditorReady(editor as never));
    expect(editor.commands.setContent).not.toHaveBeenCalled();
    expect(result.current.dirty).toBe(false);
  });

  it("debounces saving the draft to storage while typing", () => {
    vi.useFakeTimers();
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    act(() => result.current.handleEditorChange());
    expect(readDescriptionDraft("t1")).toBeNull();
    act(() => vi.advanceTimersByTime(400));
    expect(readDescriptionDraft("t1")?.doc).toEqual(doc("Edited body"));
  });

  it("saves through the action, clears the draft and refreshes; failures keep the text dirty", async () => {
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    await act(async () => result.current.saveDescription());
    expect(spies.update).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "w1", key: "ENG-1", description: "Edited body", expectedUpdatedAt: ticket.updatedAt }),
    );
    expect(result.current.dirty).toBe(false);
    expect(result.current.editing).toBe(false);
    expect(spies.refresh).toHaveBeenCalled();
    expect(spies.success).toHaveBeenCalledWith(en.tickets.descriptionSaved);

    spies.update.mockResolvedValueOnce({ ok: false, error: { message: "nope", fields: { descriptionJson: "Bad doc" } } });
    act(() => result.current.handleEditorChange());
    await act(async () => result.current.saveDescription());
    expect(spies.error).toHaveBeenCalledWith("Bad doc");
    expect(result.current.dirty).toBe(true);
  });

  it("cancel restores the server content and clears the draft", () => {
    saveDescriptionDraft("t1", doc("Draft body"), ticket.updatedAt);
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.cancelDescription());
    expect(editor.commands.setContent).toHaveBeenCalledWith(ORIGINAL, { emitUpdate: false });
    expect(result.current.dirty).toBe(false);
    expect(readDescriptionDraft("t1")).toBeNull();
  });

  it("uploads a description image and reports failures as null", async () => {
    const { result } = mount();
    const file = new File(["x"], "shot.png", { type: "image/png" });
    await expect(result.current.uploadDescriptionImage(file)).resolves.toBe("/api/attachments/x/download");

    spies.upload.mockRejectedValueOnce(new Error("too big"));
    await expect(result.current.uploadDescriptionImage(file)).resolves.toBeNull();
    expect(spies.error).toHaveBeenCalledWith("too big");
  });

  it("inserts and replaces AI drafts through the editor", () => {
    const editor = fakeEditor();
    const { result } = mount();
    act(() => result.current.handleEditorReady(editor as never));
    act(() => result.current.insertAiDraft("AI line"));
    expect(editor.insert).toHaveBeenCalled();
    act(() => result.current.replaceAiDraft("AI replacement"));
    expect(editor.commands.setContent).toHaveBeenCalledWith(expect.objectContaining({ type: "doc" }));
  });
});
