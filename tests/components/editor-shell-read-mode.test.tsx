// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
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
    expect(screen.queryByText(en.editor.footerHint)).toBeNull();
  });

  it("keeps the bordered editor chrome and footer hint while editing", async () => {
    const { container } = render(withIntl(<EditorShell content={doc} />));
    await screen.findByText(en.editor.footerHint);
    const shell = container.querySelector('[data-slot="editor-shell"]');
    expect(shell?.hasAttribute("data-editable")).toBe(true);
    expect(shell?.className).toMatch(/\bborder\b/);
  });

  it("keeps the frame, toolbar and footer when a form locks its editor (variant=field)", async () => {
    const { container } = render(withIntl(<EditorShell editable={false} variant="field" content={doc} />));
    await screen.findByText(en.editor.footerHint);
    const shell = container.querySelector('[data-slot="editor-shell"]');
    expect(shell?.hasAttribute("data-framed")).toBe(true);
    expect(shell?.className).toMatch(/\bborder\b/);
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
    await screen.findByText(en.editor.footerHint);
    expect(screen.queryByText("Add a description…")).toBeNull();
  });
});
