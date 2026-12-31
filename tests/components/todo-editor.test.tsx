// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TodoEditor } from "@/components/todos/todo-editor";
import en from "@/messages/en.json";

beforeAll(() => {
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});
afterEach(() => cleanup());

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const ui = (props: Partial<React.ComponentProps<typeof TodoEditor>> = {}) =>
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{ todos: en.todos, tickets: en.tickets, uploads: en.uploads, common: en.common, editor: en.editor }}
    >
      <TodoEditor workspaceId="w1" ariaLabel="New to-do" submitLabel="Add" onSave={vi.fn(async () => null)} {...props} />
    </NextIntlClientProvider>,
  );

const openSubmit = () => screen.getByRole("button", { name: "Add" }) as HTMLButtonElement;

describe("TodoEditor", () => {
  it("rests as one quiet line until used", async () => {
    ui();
    await screen.findByLabelText("New to-do");
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    const field = await screen.findByLabelText("New to-do");
    act(() => {
      fireEvent.focus(field);
    });
    expect(openSubmit().disabled).toBe(true);
  });

  it("keeps action row and Cancel visible when editing an existing item", async () => {
    const onCancel = vi.fn();
    ui({ onCancel, initialDoc: doc("Existing") });
    expect(await screen.findByText("Existing")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.cancel })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("saves the document and resets in add mode", async () => {
    const onSave = vi.fn(async () => null);
    ui({ onSave, initialDoc: doc("Buy milk") });
    fireEvent.click(openSubmit());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect((onSave.mock.calls as unknown as [{ type: string }][])[0]?.[0]).toMatchObject({ type: "doc" });
  });

  it("shows the returned error and keeps the draft", async () => {
    const onSave = vi.fn(async () => "Too long");
    ui({ onSave, initialDoc: doc("Keep me") });
    fireEvent.click(openSubmit());
    expect(await screen.findByText("Too long")).toBeTruthy();
    expect(await screen.findByText("Keep me")).toBeTruthy();
  });

  it("shows saveFailed when the save throws", async () => {
    const onSave = vi.fn(async () => {
      throw new Error("offline");
    });
    ui({ onSave, initialDoc: doc("Retry") });
    fireEvent.click(openSubmit());
    expect(await screen.findByText(en.todos.saveFailed)).toBeTruthy();
  });

  it("keeps the draft when editing an existing item fails", async () => {
    const onSave = vi.fn(async () => "Conflict");
    ui({ onSave, onCancel: vi.fn(), initialDoc: doc("Draft") });
    fireEvent.click(openSubmit());
    expect(await screen.findByText("Conflict")).toBeTruthy();
    expect(await screen.findByText("Draft")).toBeTruthy();
  });
});
