// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssigneePicker } from "@/components/tickets/pickers/entity-pickers";
import en from "@/messages/en.json";

const users = [
  { id: "u-ada", name: "Ada" },
  { id: "u-mo", name: "Mo" },
  { id: "u-gone", name: "Gone", deactivated: true },
  ...["Bo", "Cy", "Di", "Ed"].map((name) => ({ id: `u-${name}`, name })),
];

function open(props: Partial<React.ComponentProps<typeof AssigneePicker>> = {}) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AssigneePicker users={users} {...props} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Assignee/ }));
}

const assignToMe = () => screen.queryByRole("menuitem", { name: en.tickets.assignToMe });

afterEach(cleanup);

describe("AssigneePicker", () => {
  it("does not offer a deactivated person", () => {
    open({ value: "" });
    expect(screen.queryByRole("menuitemradio", { name: /Gone/ })).toBeNull();
    expect(screen.getByRole("menuitemradio", { name: /Ada/ })).toBeTruthy();
  });

  it("keeps a deactivated current assignee visible", () => {
    open({ value: "u-gone" });
    expect(screen.getByRole("menuitemradio", { name: /Gone/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("assigns to the current user in one click, also while searching", () => {
    const onValueChange = vi.fn();
    open({ value: "", currentUserId: "u-mo", onValueChange });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "zzz" } });
    const shortcut = assignToMe();
    if (!shortcut) throw new Error("shortcut missing");
    fireEvent.click(shortcut);
    expect(onValueChange).toHaveBeenCalledWith("u-mo");
  });

  it("has no shortcut when the ticket is already yours", () => {
    open({ value: "u-mo", currentUserId: "u-mo" });
    expect(assignToMe()).toBeNull();
  });

  it("has no shortcut unless asked, or for someone who cannot be picked", () => {
    open({ value: "" });
    expect(assignToMe()).toBeNull();
    cleanup();
    open({ value: "", currentUserId: "u-gone" });
    expect(assignToMe()).toBeNull();
  });
});
