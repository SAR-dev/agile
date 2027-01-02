// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomFieldInput } from "@/components/tickets/custom-field-input";
import type { ProjectFieldView } from "@/lib/projects/fields";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const field = (kind: ProjectFieldView["kind"], label = "Custom"): ProjectFieldView =>
  ({ id: "f1", key: "custom", label, kind, required: false, options: kind === "select" ? ["Alpha", "Beta"] : null }) as ProjectFieldView;

const ui = (props: Partial<React.ComponentProps<typeof CustomFieldInput>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CustomFieldInput field={field("text")} value={null} people={[]} onChange={vi.fn()} {...props} />
    </NextIntlClientProvider>,
  );

describe("CustomFieldInput", () => {
  it("commits trimmed text on blur and treats blank as unset", async () => {
    const onChange = vi.fn(async () => true);
    ui({ onChange, value: "Old" });
    const input = screen.getByLabelText("Custom") as HTMLInputElement;
    expect(input.value).toBe("Old");
    fireEvent.change(input, { target: { value: "  New  " } });
    fireEvent.blur(input);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("  New  "));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.blur(input);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));
  });

  it("keeps typed text when the save failed", async () => {
    const onChange = vi.fn(async () => false);
    const { rerender } = ui({ onChange, value: "Old" });
    const input = screen.getByLabelText("Custom") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Retry me" } });
    fireEvent.blur(input);
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <CustomFieldInput field={field("text")} value="Old" people={[]} onChange={onChange} />
      </NextIntlClientProvider>,
    );
    expect((screen.getByLabelText("Custom") as HTMLInputElement).value).toBe("Retry me");
  });

  it("parses numbers on blur and clears invalid input", async () => {
    const onChange = vi.fn(async () => true);
    ui({ field: field("number"), onChange, value: 3 });
    const input = screen.getByLabelText("Custom") as HTMLInputElement;
    expect(input.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(input, { target: { value: "12.5" } });
    fireEvent.blur(input);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(12.5));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));
  });

  it("commits dates immediately", async () => {
    const onChange = vi.fn();
    ui({ field: field("date"), value: "2026-01-01", onChange });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Custom"), { target: { value: "2026-02-02" } });
    });
    expect(onChange).toHaveBeenCalledWith("2026-02-02");
  });

  it("commits checkboxes as booleans", async () => {
    const onChange = vi.fn();
    ui({ field: field("checkbox"), value: false, onChange });
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: "Custom" }));
    });
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("passes aria attributes and disabled state", () => {
    ui({ ariaInvalid: true, ariaDescribedBy: "err", disabled: true });
    const input = screen.getByLabelText("Custom") as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("err");
    expect(input.disabled).toBe(true);
  });
});
