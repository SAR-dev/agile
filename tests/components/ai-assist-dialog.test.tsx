// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiAssistDialog } from "@/components/ai/ai-assist-dialog";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof AiAssistDialog>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ ai: en.ai, common: en.common }}>
      <AiAssistDialog
        currentText="Existing body"
        open
        onOpenChange={vi.fn()}
        onInsert={vi.fn()}
        onReplace={vi.fn()}
        request={vi.fn(async () => ({ ok: true, data: { text: "Generated draft" } }) as const)}
        {...props}
      />
    </NextIntlClientProvider>,
  );

describe("AiAssistDialog", () => {
  it("sends the trimmed instruction and current text, then inserts the draft", async () => {
    const request = vi.fn(async () => ({ ok: true, data: { text: "Generated draft" } }) as const);
    const onInsert = vi.fn();
    const onOpenChange = vi.fn();
    ui({ request, onInsert, onOpenChange });
    fireEvent.change(screen.getByLabelText(en.ai.draft.instruction), { target: { value: "  Summarise  " } });
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.generate }));
    await waitFor(() => expect(screen.getByText("Generated draft")).toBeTruthy());
    expect(request).toHaveBeenCalledWith({ currentText: "Existing body", instruction: "Summarise" });
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.insertBelow }));
    expect(onInsert).toHaveBeenCalledWith("Generated draft");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the server error and keeps Generate available", async () => {
    const request = vi.fn(async () => ({ ok: false, error: { code: "validation", message: "Provider down" } }) as const);
    ui({ request });
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.generate }));
    expect(await screen.findByText("Provider down")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.ai.draft.generate })).toBeTruthy();
  });

  it("can discard the replace confirmation", async () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.generate }));
    await waitFor(() => expect(screen.getByText("Generated draft")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.replace }));
    expect(screen.getByText(en.ai.draft.replaceTitle)).toBeTruthy();
    const discardButtons = screen.getAllByRole("button", { name: en.ai.draft.discard });
    fireEvent.click(discardButtons[0] as HTMLElement);
    await waitFor(() => expect(screen.queryByText(en.ai.draft.replaceTitle)).toBeNull());
  });

  it("confirms before replacing the description", async () => {
    const onReplace = vi.fn();
    const onOpenChange = vi.fn();
    ui({ onReplace, onOpenChange });
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.generate }));
    await waitFor(() => expect(screen.getByText("Generated draft")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: en.ai.draft.replace }));
    const replaceButtons = screen.getAllByRole("button", { name: en.ai.draft.replace });
    fireEvent.click(replaceButtons[0] as HTMLElement);
    expect(onReplace).toHaveBeenCalledWith("Generated draft");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("uses custom labels when provided", () => {
    ui({ labels: { title: "Custom title", generate: "Custom generate" } });
    expect(screen.getByText("Custom title")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Custom generate" })).toBeTruthy();
  });

  it("shows the Japanese output-language label", () => {
    render(
      <NextIntlClientProvider locale="ja" messages={en}>
        <AiAssistDialog currentText="" open onOpenChange={vi.fn()} onInsert={vi.fn()} onReplace={vi.fn()} request={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(new RegExp(en.common.languages.ja))).toBeTruthy();
  });
});
