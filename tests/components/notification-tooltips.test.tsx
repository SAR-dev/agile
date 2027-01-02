// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotificationBell } from "@/components/notifications/notification-bell";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/notifications", () => ({ markAllNotificationsReadAction: vi.fn(), markNotificationReadAction: vi.fn() }));

afterEach(cleanup);

describe("notification bell", () => {
  it("shows a tooltip on keyboard focus", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <NotificationBell data={{ unreadCount: 0, items: [], href: "#" }} />
      </NextIntlClientProvider>,
    );
    const bell = screen.getByRole("button", { name: en.shell.notifications });
    // jsdom does not track focus-visible.
    bell.matches = () => true;
    fireEvent.focus(bell);
    expect((await screen.findByRole("tooltip")).textContent).toBe(en.shell.notifications);
  });
});
