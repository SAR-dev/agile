// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorShell } from "@/components/wiki/editor-shell";
import en from "@/messages/en.json";

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, ai: en.ai, common: en.common }}>
      {node}
    </NextIntlClientProvider>
  );
}

const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Extract payment step" }] }] };

afterEach(cleanup);

describe("EditorShell read-only view", () => {
  it("is plain content: no box, no toolbar, no editing footer hint", async () => {
    const { container } = render(withIntl(<EditorShell editable={false} content={doc} />));
    await screen.findByText("Extract payment step");
    const shell = container.querySelector('[data-slot="editor-shell"]');
    expect(shell?.hasAttribute("data-editable")).toBe(false);
    expect(shell?.className).not.toMatch(/\bborder\b|\bbg-card\b/);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("writes on a borderless canvas without a fixed toolbar", async () => {
    const { container } = render(withIntl(<EditorShell content={doc} />));
    await screen.findByText("Extract payment step");
    expect(screen.queryByRole("toolbar")).toBeNull();
    const shell = container.querySelector('[data-slot="editor-shell"]');
    expect(shell?.hasAttribute("data-editable")).toBe(true);
    expect(shell?.className).not.toMatch(/\bborder\b|\bbg-card\b/);
  });

  it("does not follow links when a form locks its editor (variant=canvas)", async () => {
    const linked = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Spec", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }],
        },
      ],
    };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(withIntl(<EditorShell editable={false} variant="canvas" content={linked} />));
    await screen.findByText("Spec");
    fireEvent.click(screen.getByText("Spec"));
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("shows the empty prompt only when read-only and empty", async () => {
    const prompt = <span>Add a description…</span>;
    const empty = { type: "doc", content: [{ type: "paragraph" }] };
    const { rerender } = render(withIntl(<EditorShell editable={false} content={empty} emptyFallback={prompt} />));
    await waitFor(() => expect(screen.getByText("Add a description…")).toBeTruthy());

    rerender(withIntl(<EditorShell editable={false} content={doc} emptyFallback={prompt} />));
    await screen.findByText("Extract payment step");
    expect(screen.queryByText("Add a description…")).toBeNull();

    rerender(withIntl(<EditorShell editable content={empty} emptyFallback={prompt} />));
    await screen.findByRole("textbox", { name: "Page content" });
    expect(screen.queryByText("Add a description…")).toBeNull();
  });
});
