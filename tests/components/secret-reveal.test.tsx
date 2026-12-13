// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecretReveal } from "@/components/ui/secret-reveal";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderReveal(onRotate?: () => void) {
  render(
    <NextIntlClientProvider locale="en" messages={{ sharedUi: en.sharedUi, common: en.common }}>
      <SecretReveal value="s3cr3t-value" onRotate={onRotate} />
    </NextIntlClientProvider>,
  );
}

describe("SecretReveal", () => {
  it("masks the secret until revealed, then hides it again", () => {
    renderReveal();
    expect(screen.queryByText("s3cr3t-value")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /reveal/i }));
    expect(screen.getByText("s3cr3t-value")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /hide/i }));
    expect(screen.queryByText("s3cr3t-value")).toBeNull();
  });

  it("calls onRotate from the rotate button", () => {
    const onRotate = vi.fn();
    renderReveal(onRotate);
    fireEvent.click(screen.getByRole("button", { name: /rotate/i }));
    expect(onRotate).toHaveBeenCalledTimes(1);
  });
});
