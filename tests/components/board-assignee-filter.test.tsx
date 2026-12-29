// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardToolbar } from "@/app/w/[ws]/p/[key]/board/board-toolbar-client";
import en from "@/messages/en.json";

afterEach(cleanup);

describe("board assignee filter", () => {
  it("shows a selected person as an avatar named for them, without a native title", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <BoardToolbar
          filters={{
            scope: "all",
            query: "",
            assigneeIds: ["u-ada"],
            labels: [],
            types: [],
            epics: [],
            mine: false,
            blocked: false,
            groupBy: "none",
          }}
          people={[{ id: "u-ada", name: "Ada Lovelace" }]}
          labels={[]}
          ticketTypes={[]}
          epics={[]}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
    const avatar = screen.getByRole("img", { name: "Ada Lovelace" });
    expect(avatar.querySelector("[title]")).toBeNull();
    expect(avatar.getAttribute("title")).toBeNull();
  });
});
