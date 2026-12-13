// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderMatrix(onChange = vi.fn()) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ account: en.account }}>
      <NotificationSettingsMatrix
        rows={[{ type: "mentioned", label: "Mentions", description: "Someone @mentions you", inApp: true, email: false }]}
        onChange={onChange}
      />
    </NextIntlClientProvider>,
  );
}

describe("NotificationSettingsMatrix", () => {
  it("names each checkbox by row and channel", () => {
    renderMatrix();
    const inApp = screen.getByRole("checkbox", { name: "Mentions in app" });
    const email = screen.getByRole("checkbox", { name: "Mentions email" });
    expect(inApp.getAttribute("aria-checked")).toBe("true");
    expect(email.getAttribute("aria-checked")).toBe("false");
  });

  it("reports toggles with type and channel", () => {
    const onChange = vi.fn();
    renderMatrix(onChange);
    fireEvent.click(screen.getByRole("checkbox", { name: "Mentions email" }));
    expect(onChange).toHaveBeenCalledWith("mentioned", "email", true);
  });
});
