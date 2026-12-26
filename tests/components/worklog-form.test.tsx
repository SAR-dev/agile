// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorklogForm } from "@/components/tickets/worklog-form";
import en from "@/messages/en.json";

afterEach(cleanup);

const noop = () => undefined;
const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

function form(props: Partial<React.ComponentProps<typeof WorklogForm>> = {}) {
  return (
    <WorklogForm
      ticketKey="ENG-1"
      minutes=""
      startedOn="2026-12-21"
      comment=""
      minutesError={null}
      busy={false}
      onMinutesChange={noop}
      onStartedOnChange={noop}
      onCommentChange={noop}
      onSubmit={noop}
      {...props}
    />
  );
}

describe("WorklogForm", () => {
  it("keeps two copies on one page from sharing field ids", () => {
    render(
      withIntl(
        <>
          {form()}
          {form()}
        </>,
      ),
    );
    const ids = screen.getAllByLabelText(en.tickets.worklogMinutes).map((input) => input.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("exposes the minutes field to the caller so a server error can focus it", () => {
    const ref = React.createRef<HTMLInputElement>();
    render(withIntl(form({ minutesRef: ref })));
    expect(ref.current).toBe(screen.getByLabelText(en.tickets.worklogMinutes));
  });

  it("announces a minutes error and ties it to the field", () => {
    render(withIntl(form({ minutes: "0", minutesError: "Too small" })));
    const input = screen.getByLabelText(en.tickets.worklogMinutes);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Too small");
    expect(input.getAttribute("aria-describedby")).toBe(alert.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("submits with the button only when minutes are filled in", () => {
    const onSubmit = vi.fn();
    const { rerender } = render(withIntl(form({ onSubmit })));
    expect((screen.getByRole("button", { name: en.tickets.logTime }) as HTMLButtonElement).disabled).toBe(true);
    rerender(withIntl(form({ onSubmit, minutes: "30" })));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.logTime }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
