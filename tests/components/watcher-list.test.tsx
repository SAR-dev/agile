// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type Watcher, WatcherList } from "@/components/tickets/watcher-list";
import en from "@/messages/en.json";

const people = [
  { id: "u1", name: "Aiko" },
  { id: "u2", name: "Ben" },
  { id: "u3", name: "Chika" },
];

function view(watchers: Watcher[], onToggle = vi.fn(), busy = false) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <WatcherList people={people} watchers={watchers} onToggle={onToggle} busy={busy} />
    </NextIntlClientProvider>
  );
}

const names = () => screen.queryAllByRole("option").map((row) => people.find((person) => row.textContent?.includes(person.name))?.name);
const row = (name: string) => screen.getByRole("option", { name: new RegExp(name) });

beforeAll(() => {
  // cmdk needs these two; jsdom has neither.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(() => cleanup());

describe("WatcherList", () => {
  it("lists watchers first, marked and with their reason", () => {
    render(view([{ id: "u2", name: "Ben", reason: "reporter" }]));
    expect(names()).toEqual(["Ben", "Aiko", "Chika"]);
    expect(row("Ben").textContent).toContain(en.sharedUi.watcher.watching);
    expect(row("Ben").textContent).toContain(en.sharedUi.watchReason.reporter);
    expect(row("Aiko").textContent).not.toContain(en.sharedUi.watcher.watching);
  });

  it("adds and removes by click and by Enter", () => {
    const onToggle = vi.fn();
    render(view([{ id: "u2", name: "Ben" }], onToggle));
    fireEvent.click(row("Chika"));
    expect(onToggle).toHaveBeenLastCalledWith("u3", true);
    const search = screen.getByLabelText(en.sharedUi.watcher.search);
    fireEvent.change(search, { target: { value: "ben" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onToggle).toHaveBeenLastCalledWith("u2", false);
  });

  it("keeps rows in place when ticks change and after a search is cleared", () => {
    const { rerender } = render(view([{ id: "u2", name: "Ben" }]));
    rerender(view([{ id: "u3", name: "Chika" }]));
    expect(names()).toEqual(["Ben", "Aiko", "Chika"]);
    const search = screen.getByLabelText(en.sharedUi.watcher.search);
    fireEvent.change(search, { target: { value: "chi" } });
    expect(names()).toEqual(["Chika"]);
    fireEvent.change(search, { target: { value: "" } });
    expect(names()).toEqual(["Ben", "Aiko", "Chika"]);
  });

  it("ignores picks while busy", () => {
    const onToggle = vi.fn();
    render(view([], onToggle, true));
    fireEvent.click(row("Aiko"));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
