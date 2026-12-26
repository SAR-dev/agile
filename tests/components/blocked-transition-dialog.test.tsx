// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BlockedTransitionDialog } from "@/components/tickets/blocked-transition-dialog";
import en from "@/messages/en.json";

afterEach(() => cleanup());

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

function wrap(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );
}

const blockers = [{ projectKey: "ENG", number: 38, title: "Login redirect", statusName: "In progress", category: "doing" as const }];

describe("BlockedTransitionDialog", () => {
  it("offers the hand-confirm override to leads and lists the blockers", () => {
    const onConfirm = vi.fn();
    wrap(<BlockedTransitionDialog open onOpenChange={() => {}} blockers={blockers} canOverride onConfirm={onConfirm} />);
    expect(screen.getByText("Blocked by open tickets")).toBeTruthy();
    expect(screen.getByText("Login redirect")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move anyway" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows the refused variant without an override to non-leads", () => {
    wrap(<BlockedTransitionDialog open onOpenChange={() => {}} blockers={blockers} canOverride={false} onConfirm={() => {}} />);
    expect(screen.queryByRole("button", { name: "Move anyway" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.getByText(/Only project leads can override this/)).toBeTruthy();
  });

  it("wires Cancel to onOpenChange(false) (the ui Cancel button is not a Radix primitive)", () => {
    const onOpenChange = vi.fn();
    wrap(<BlockedTransitionDialog open onOpenChange={onOpenChange} blockers={blockers} canOverride onConfirm={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("disables both actions while the confirmed move is in flight", () => {
    wrap(<BlockedTransitionDialog open onOpenChange={() => {}} blockers={blockers} canOverride busy onConfirm={() => {}} />);
    expect((screen.getByRole("button", { name: "Move anyway" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
