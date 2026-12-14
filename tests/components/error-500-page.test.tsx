// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Error500Page } from "@/components/system/error-500-page";
import en from "@/messages/en.json";

afterEach(() => cleanup());

describe("Error500Page", () => {
  it("calls onRetry from the retry button and names the reference id", () => {
    const onRetry = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ system: en.system }}>
        <Error500Page referenceId="err_test123" onRetry={onRetry} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/err_test123/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
