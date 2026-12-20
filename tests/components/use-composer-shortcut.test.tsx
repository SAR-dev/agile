// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComposerShortcut } from "@/components/comments/use-composer-shortcut";

afterEach(() => cleanup());
beforeEach(() => {
  // Run the "next frame" synchronously so a test can assert right after the key press.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(0);
    return 0;
  });
});

/** Stands in for a TipTap surface: a focusable contenteditable. */
function Editable({ id }: { id: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a contenteditable surface is focusable, like the real editor
    <div data-testid={id} contentEditable suppressContentEditableWarning tabIndex={0} />
  );
}

function Page({
  beforeFocus,
  withDialog = false,
  bySelector = false,
}: {
  beforeFocus?: () => void;
  withDialog?: boolean;
  bySelector?: boolean;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  useComposerShortcut(bySelector ? "#scope" : ref, beforeFocus);
  return (
    <div>
      <input aria-label="elsewhere" />
      <Editable id="outside editor" />
      {withDialog ? <div role="dialog">dialog</div> : null}
      <div ref={ref} id="scope">
        <div data-slot="comment-composer">
          <Editable id="main composer" />
        </div>
        <div data-slot="comment-composer">
          <Editable id="reply composer" />
        </div>
      </div>
    </div>
  );
}

const main = () => document.querySelector<HTMLElement>("[data-testid='main composer']");

describe("useComposerShortcut", () => {
  it("focuses the first (main) composer on M and consumes the key", () => {
    render(<Page />);
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(document.body, { key: "m" });
    });
    expect(document.activeElement).toBe(main());
    expect(notPrevented).toBe(false);
  });

  it("also works with caps lock on", () => {
    render(<Page />);
    act(() => {
      fireEvent.keyDown(document.body, { key: "M" });
    });
    expect(document.activeElement).toBe(main());
  });

  it("lets the page reveal the composer first", () => {
    const beforeFocus = vi.fn();
    render(<Page beforeFocus={beforeFocus} />);
    act(() => {
      fireEvent.keyDown(document.body, { key: "m" });
    });
    expect(beforeFocus).toHaveBeenCalledTimes(1);
  });

  it("is ignored while typing in a field or an editor", () => {
    render(<Page />);
    const input = document.querySelector<HTMLInputElement>("input") as HTMLInputElement;
    input.focus();
    act(() => {
      fireEvent.keyDown(input, { key: "m" });
    });
    expect(document.activeElement).toBe(input);

    const editor = document.querySelector<HTMLElement>("[data-testid='outside editor']") as HTMLElement;
    editor.focus();
    act(() => {
      fireEvent.keyDown(editor, { key: "m" });
    });
    expect(document.activeElement).toBe(editor);
  });

  it("is ignored with a modifier held or while a key repeats", () => {
    render(<Page />);
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { repeat: true }]) {
      act(() => {
        fireEvent.keyDown(document.body, { key: "m", ...init });
      });
      expect(document.activeElement).not.toBe(main());
    }
  });

  it("is ignored while an unrelated dialog is open", () => {
    render(<Page withDialog />);
    const dialog = document.querySelector<HTMLElement>("[role='dialog']") as HTMLElement;
    act(() => {
      fireEvent.keyDown(dialog, { key: "m" });
    });
    expect(document.activeElement).not.toBe(main());
  });

  it("also accepts a selector for a section the component renders itself", () => {
    render(<Page bySelector />);
    act(() => {
      fireEvent.keyDown(document.body, { key: "m" });
    });
    expect(document.activeElement).toBe(main());
  });

  it("marks its scope while live, so the resting hint can show, and clears it on unmount", () => {
    const { unmount } = render(<Page />);
    expect(document.getElementById("scope")?.hasAttribute("data-composer-shortcut")).toBe(true);
    unmount();
    expect(document.querySelector("[data-composer-shortcut]")).toBeNull();
  });

  it("stops listening after unmount", () => {
    const beforeFocus = vi.fn();
    const { unmount } = render(<Page beforeFocus={beforeFocus} />);
    unmount();
    fireEvent.keyDown(document.body, { key: "m" });
    expect(beforeFocus).not.toHaveBeenCalled();
  });
});
