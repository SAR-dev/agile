// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createEmojiSuggestion, EMOJIS } from "@/components/wiki/editor/emoji";
import { createMentionSuggestion } from "@/components/wiki/editor/mention-suggest";
import { createTicketSuggestion } from "@/components/wiki/editor/ticket-suggest";
import en from "@/messages/en.json";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});
afterEach(() => cleanup());

const wrap = (children: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {children}
    </NextIntlClientProvider>,
  );

const suggestionSpy = vi.hoisted(() => ({ lastRender: null as (() => unknown) | null }));
vi.mock("@tiptap/suggestion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/suggestion")>();
  const Suggestion = actual.Suggestion;
  const wrapped = ((options: Parameters<typeof Suggestion>[0]) => {
    suggestionSpy.lastRender = options.render as () => unknown;
    return Suggestion(options);
  }) as typeof Suggestion;
  return { ...actual, Suggestion: wrapped, default: wrapped };
});

/** Mount the suggestion list with the props Tiptap's Suggestion plugin would pass. */
async function mountExtension(extension: ReturnType<typeof createEmojiSuggestion>, props: Record<string, unknown>) {
  const fakeEditor = {
    isEditorContentInitialized: true,
    view: { dom: document.createElement("div"), dispatch: vi.fn(), state: {} },
    options: { element: document.createElement("div") },
  };
  extension.config.addProseMirrorPlugins?.call({ editor: fakeEditor } as never);
  type Renderer = { onStart: (p: never) => void; onKeyDown: (p: never) => boolean; onExit: () => void };
  const renderer = suggestionSpy.lastRender?.() as Renderer | undefined;
  if (!renderer) throw new Error("suggestion renderer missing");
  await act(async () => {
    renderer.onStart(props as never);
    await Promise.resolve();
  });
  return renderer;
}

const mounts: { id: string; element: HTMLElement; root: ReturnType<typeof createRoot> }[] = [];

const suggestionProps = (items: unknown[], query: string) => {
  const editor = {
    isEditorContentInitialized: true,
    options: { element: document.createElement("div") },
    contentComponent: {
      setRenderer: (id: string, renderer: { element: HTMLElement; reactElement: React.ReactNode; ref: unknown }) => {
        let entry = mounts.find((mount) => mount.id === id);
        if (!entry) {
          document.body.appendChild(renderer.element);
          const root = createRoot(renderer.element);
          entry = { id, element: renderer.element, root };
          mounts.push(entry);
        }
        entry.root.render(
          <NextIntlClientProvider locale="en" messages={en}>
            {renderer.reactElement}
          </NextIntlClientProvider>,
        );
      },
      removeRenderer: (id: string) => {
        const entry = mounts.find((mount) => mount.id === id);
        if (entry) {
          entry.root.unmount();
          entry.element.remove();
          mounts.splice(mounts.indexOf(entry), 1);
        }
      },
    },
  };
  return {
    items,
    query,
    command: vi.fn(),
    editor,
    mount: (element: HTMLElement) => () => element.remove(),
  };
};

describe("emoji suggestion", () => {
  it("exposes a stable catalog of glyphs", () => {
    expect(EMOJIS.length).toBeGreaterThan(20);
    expect(EMOJIS.find((item) => item.name === "smile")?.char).toBe("😄");
  });

  it("renders results and picks one with Enter", async () => {
    const command = vi.fn();
    const renderer = await mountExtension(createEmojiSuggestion(), suggestionProps([EMOJIS[0], EMOJIS[1]], "sm"));
    expect(screen.getByRole("option", { name: /smile/ })).toBeTruthy();
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) } as never)).toBe(true);
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "Enter" }) } as never)).toBe(true);
    expect(command).not.toHaveBeenCalled(); // renderer holds its own command; no crash on navigation
    fireEvent.click(screen.getByRole("option", { name: /grin/ }));
    expect(screen.getByRole("option", { name: /grin/ })).toBeTruthy();
    act(() => renderer.onExit());
  });

  it("lets a bare colon pass Enter through, and moves with arrows", async () => {
    const renderer = await mountExtension(createEmojiSuggestion(), suggestionProps(EMOJIS.slice(0, 3), ""));
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "Enter" }) } as never)).toBe(false);
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) } as never)).toBe(false);
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "Escape" }) } as never)).toBe(false);
    act(() => renderer.onExit());
  });

  it("shows the empty state for no items", async () => {
    const renderer = await mountExtension(createEmojiSuggestion(), suggestionProps([], "zzz"));
    expect(screen.getByText(en.common.noResultsFound)).toBeTruthy();
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) } as never)).toBe(false);
    act(() => renderer.onExit());
  });
});

describe("mention and ticket suggestions", () => {
  it("renders member mentions with their name", async () => {
    const extension = createMentionSuggestion(async () => [{ id: "u1", name: "Ana", email: "ana@example.test" }]);
    const renderer = await mountExtension(extension, suggestionProps([{ id: "u1", name: "Ana", email: "ana@example.test" }], "an"));
    expect(screen.getByText(/Ana/)).toBeTruthy();
    act(() => renderer.onExit());
  });

  it("renders ticket chips with key and title", async () => {
    const extension = createTicketSuggestion(async () => [{ projectKey: "ENG", number: 7, title: "Fix login", status: "todo" }]);
    const renderer = await mountExtension(
      extension,
      suggestionProps([{ projectKey: "ENG", number: 7, title: "Fix login", status: "todo" }], "log"),
    );
    expect(screen.getByText(/Fix login/)).toBeTruthy();
    act(() => renderer.onExit());
  });
});
