// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageFrameDemos } from "@/app/showcase/page-frame-demos";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "demo" }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/showcase",
}));

afterEach(() => cleanup());

describe("PageFrameDemos", () => {
  it("shows each page type on one shared h-14 header line", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <PageFrameDemos />
      </NextIntlClientProvider>,
    );
    // Standard and Data keep the capped/wide PageHeader geometry.
    expect(screen.getByRole("heading", { name: en.showcase.pageHeaderCapped })).toBeTruthy();
    expect(screen.getByRole("heading", { name: en.showcase.pageHeaderWide })).toBeTruthy();
    for (const header of container.querySelectorAll('[data-slot="page-header"]')) {
      expect(header.className).toContain("h-14");
    }
    // Settings/forms: max-w-2xl section card inside the standard PageBody.
    const settingsCard = screen.getByText(en.showcase.pageFrameSettingsBody).closest("div.max-w-2xl");
    expect(settingsCard).toBeTruthy();
    // Reading: own WikiPageFrame, no PageHeader for that type.
    expect(screen.getByText(en.showcase.pageFrameReading)).toBeTruthy();
    expect(container.querySelector('[data-slot="wiki-page-frame"]')).toBeTruthy();
    // Full height: column layout only.
    expect(screen.getByText(en.showcase.pageFrameFullHeight)).toBeTruthy();
    expect(screen.getByText(en.showcase.pageFrameFullHeightList)).toBeTruthy();
  });
});
