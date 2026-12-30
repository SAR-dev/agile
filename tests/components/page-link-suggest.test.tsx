// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createPageLinkSuggestion } from "@/components/wiki/editor/page-link-suggest";
import en from "@/messages/en.json";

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

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});
afterEach(() => cleanup());

const mounts: { id: string; element: HTMLElement; root: ReturnType<typeof createRoot> }[] = [];
const suggestionProps = (items: unknown[], query: string) => ({
  items,
  query,
  command: vi.fn(),
  editor: {
    isEditorContentInitialized: true,
    options: { element: document.createElement("div") },
    contentComponent: {
      setRenderer: (id: string, renderer: { element: HTMLElement; reactElement: React.ReactNode }) => {
        let entry = mounts.find((mount) => mount.id === id);
        if (!entry) {
          document.body.appendChild(renderer.element);
          const root = createRoot(renderer.element);
          entry = { id, element: renderer.element, root };
          mounts.push(entry);
        }
        entry.root.render(<NextIntlClientProviderImpl>{renderer.reactElement}</NextIntlClientProviderImpl>);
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
  },
  mount: (element: HTMLElement) => () => element.remove(),
});

function NextIntlClientProviderImpl({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      {children}
    </NextIntlClientProvider>
  );
}

import { NextIntlClientProvider } from "next-intl";

const page = (id: string, title: string, spaceKey = "DOCS") => ({ id, title, spaceKey, archived: false });

async function mountExtension(items: unknown[], query: string) {
  const extension = createPageLinkSuggestion(async () => []);
  extension.config.addProseMirrorPlugins?.call({ editor: {} } as never);
  const renderer = suggestionSpy.lastRender?.() as {
    onStart: (p: never) => void;
    onKeyDown: (p: never) => boolean;
    onExit: () => void;
  };
  await act(async () => {
    renderer.onStart(suggestionProps(items, query) as never);
    await Promise.resolve();
  });
  return renderer;
}

describe("createPageLinkSuggestion", () => {
  it("renders matching pages and picks one with Enter", async () => {
    const renderer = await mountExtension([page("p1", "Welcome"), page("p2", "Setup", "OPS")], "wel");
    expect(screen.getByRole("option", { name: /Welcome/ })).toBeTruthy();
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) } as never)).toBe(true);
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "Enter" }) } as never)).toBe(true);
    fireEvent.click(screen.getByRole("option", { name: /Setup/ }));
    act(() => renderer.onExit());
  });

  it("shows the empty state when no page matches", async () => {
    const renderer = await mountExtension([], "zzz");
    expect(screen.getByText(en.common.noResultsFound)).toBeTruthy();
    expect(renderer.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) } as never)).toBe(false);
    act(() => renderer.onExit());
  });
});
