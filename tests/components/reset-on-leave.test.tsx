// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ResetOnLeave } from "@/components/auth/reset-on-leave";

afterEach(cleanup);

const page = (mode: "visible" | "hidden") => (
  <Activity mode={mode}>
    <ResetOnLeave>
      <input aria-label="Code" />
    </ResetOnLeave>
  </Activity>
);

describe("ResetOnLeave", () => {
  it("clears what was typed once the page has been hidden", async () => {
    const view = render(page("visible"));
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123" } });

    view.rerender(page("hidden"));
    await Promise.resolve();
    view.rerender(page("visible"));

    expect((await screen.findByLabelText<HTMLInputElement>("Code")).value).toBe("");
  });
});
