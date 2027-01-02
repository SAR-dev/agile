// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncementBanner } from "@/components/system/announcement-banner";
import en from "@/messages/en.json";

const route = vi.hoisted(() => ({ path: "/a" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const banner = () => (
  <NextIntlClientProvider locale="en" messages={en}>
    <AnnouncementBanner />
  </NextIntlClientProvider>
);

describe("AnnouncementBanner", () => {
  it("switches with the arrows and keeps the choice on navigation", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const fetchMock = vi.fn(async () => ({
      json: async () => ({
        announcements: [
          { id: "1", message: "first", kind: "info" },
          { id: "2", message: "second", kind: "info" },
        ],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const view = render(banner());
    await screen.findByText("first");
    const next = screen.getByRole("button", { name: en.system.nextAnnouncement });
    fireEvent.click(next);
    expect(screen.getByText("second")).toBeTruthy();
    fireEvent.click(next);
    expect(screen.getByText("first")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.system.previousAnnouncement }));
    expect(screen.getByText("second")).toBeTruthy();

    route.path = "/b";
    view.rerender(banner());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText("second")).toBeTruthy();
  });
});
