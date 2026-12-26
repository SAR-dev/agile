// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSelectedTicket } from "@/components/tickets/use-selected-ticket";

function Harness({ initial }: { initial: string | null }) {
  const { selected, openTicket, closeTicket } = useSelectedTicket(initial);
  return (
    <div>
      <span data-testid="selected">{selected ?? "none"}</span>
      <button type="button" onClick={(event) => openTicket("ENG-42", event.currentTarget)}>
        Open ENG-42
      </button>
      <button type="button" onClick={(event) => openTicket("ENG-7", event.currentTarget)}>
        Open ENG-7
      </button>
      <button type="button" onClick={closeTicket}>
        Close
      </button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/w/demo/p/DEMO/board");
  vi.useRealTimers();
});

describe("useSelectedTicket", () => {
  it("starts from the deep-linked key", () => {
    render(<Harness initial="ENG-9" />);
    expect(screen.getByTestId("selected").textContent).toBe("ENG-9");
  });

  it("opens locally and pushes ?selected= into the URL without a navigation", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board?scope=all");
    render(<Harness initial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Open ENG-42" }));
    expect(screen.getByTestId("selected").textContent).toBe("ENG-42");
    const url = new URL(window.location.href);
    expect(url.searchParams.get("selected")).toBe("ENG-42");
    expect(url.searchParams.get("scope")).toBe("all");
  });

  it("closes locally, clears the param, and keeps other params", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board?scope=all&selected=ENG-42");
    render(<Harness initial="ENG-42" />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("selected").textContent).toBe("none");
    const url = new URL(window.location.href);
    expect(url.searchParams.has("selected")).toBe(false);
    expect(url.searchParams.get("scope")).toBe("all");
  });

  it("syncs from popstate (Back closes, Forward reopens)", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board?selected=ENG-42");
    render(<Harness initial="ENG-42" />);

    window.history.pushState(null, "", "/w/demo/p/DEMO/board");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("selected").textContent).toBe("none");

    window.history.pushState(null, "", "/w/demo/p/DEMO/board?selected=ENG-7");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("selected").textContent).toBe("ENG-7");
  });

  it("ignores a malformed selected param on popstate", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board?selected=ENG-42");
    render(<Harness initial="ENG-42" />);
    window.history.pushState(null, "", "/w/demo/p/DEMO/board?selected=not-a-key");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("selected").textContent).toBe("none");
  });

  it("closing a sheet it opened steps back over its own entry instead of pushing another", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board");
    render(<Harness initial={null} />);
    const before = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Open ENG-42" }));
    expect(window.history.length).toBe(before + 1);

    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const push = vi.spyOn(window.history, "pushState");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByTestId("selected").textContent).toBe("none");
    back.mockRestore();
    push.mockRestore();
  });

  it("does not reopen the sheet when the page is left with Back after closing", async () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board");
    render(<Harness initial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Open ENG-42" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.getByTestId("selected").textContent).toBe("none");
    expect(new URL(window.location.href).searchParams.has("selected")).toBe(false);
  });

  it("switching tickets inside an open sheet reuses the pushed entry", () => {
    window.history.replaceState(null, "", "/w/demo/p/DEMO/board");
    render(<Harness initial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Open ENG-42" }));
    const afterFirstOpen = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Open ENG-7" }));
    expect(window.history.length).toBe(afterFirstOpen);
    expect(new URL(window.location.href).searchParams.get("selected")).toBe("ENG-7");
    expect(screen.getByTestId("selected").textContent).toBe("ENG-7");
  });

  it("restores focus to the opener after closing", async () => {
    vi.useFakeTimers();
    render(<Harness initial={null} />);
    const opener = screen.getByRole("button", { name: "Open ENG-42" }) as HTMLElement;
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(document.activeElement).toBe(opener);
  });
});
