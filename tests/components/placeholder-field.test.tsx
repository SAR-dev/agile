// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PlaceholderField } from "@/components/automations/placeholder-field";
import en from "@/messages/en.json";

afterEach(cleanup);

function Field({ start }: { start: string }) {
  const [value, setValue] = React.useState(start);
  return <PlaceholderField label="Message" value={value} maxLength={100} onChange={setValue} />;
}

const setup = (start: string) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Field start={start} />
    </NextIntlClientProvider>,
  );

const input = () => screen.getByLabelText("Message") as HTMLInputElement;

describe("PlaceholderField", () => {
  it("inserts at the cursor and previews with sample values", async () => {
    setup("See  now");
    input().setSelectionRange(4, 4);
    fireEvent.keyDown(screen.getByRole("button", { name: "Insert placeholder" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Ticket key/ }));
    expect(input().value).toBe("See {{ticket.key}} now");
    expect(screen.getByText("Preview:").parentElement?.textContent).toBe("Preview: See ENG-12 now");
  });

  it("names an unknown placeholder", () => {
    setup("{{ticket.owner}}");
    expect(screen.getByRole("alert").textContent).toBe("Unknown placeholder: {{ticket.owner}}");
  });
});
