// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayPlanRange } from "@/components/day-plan/day-plan-range";
import { DocArticle } from "@/components/docs/doc-article";
import { LandingPage } from "@/components/marketing/landing-page";
import { LeaveCard } from "@/components/meetings/leave-card";
import { PrintView } from "@/components/wiki/print-view";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/w/demo/meetings",
  useParams: () => ({ ws: "demo" }),
}));
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => <img alt={String(props.alt ?? "")} /> }));
vi.mock("@/components/wiki/use-wiki-page-content", () => ({
  useWikiPageContent: () => ({ html: "<p>Print body</p>", contentRef: { current: null }, diagramsReady: Promise.resolve() }),
}));
vi.mock("@/app/actions/day-plan", () => ({ dayPlanRangeReportAction: vi.fn(async () => ({ ok: false, error: { message: "no" } })) }));

afterEach(() => cleanup());

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("previously uncovered page frames", () => {
  it("shows the configured contact email on the landing page", () => {
    render(wrap(<LandingPage />));
    const link = screen.getByRole("link", { name: en.landing.home.contact });
    expect(link.getAttribute("href")).toBe(`mailto:${process.env.CONTACT_EMAIL ?? "contact@example.com"}`);
  });

  it("lists the viewer's leave entries on the leave card", () => {
    render(
      wrap(
        <LeaveCard
          workspaceId="00000000-0000-4000-8000-000000000010"
          entries={[{ id: "l1", userId: "u1", startsOn: "2027-02-01", endsOn: "2027-02-02" }]}
        />,
      ),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByLabelText(en.meetings.people.from)).toBeTruthy();
  });

  it("renders trusted doc HTML and printable page content", () => {
    const { container } = render(wrap(<DocArticle html="<p>Doc body</p>" />));
    expect(container.textContent).toContain("Doc body");
    cleanup();
    const printed = render(wrap(<PrintView title="Guide" byline="Owner" initialHtml="<p>Print body</p>" />));
    expect(printed.getByText("Guide")).toBeTruthy();
    expect(printed.getByText("Owner")).toBeTruthy();
  });

  it("shows the range report and disables the run button when the range is reversed", () => {
    const initial = { userId: "u1", timeZone: "UTC", from: "2027-02-02", to: "2027-02-01", days: [] };
    render(wrap(<DayPlanRange workspaceId="00000000-0000-4000-8000-000000000010" initial={initial} />));
    expect(screen.getByText(en.dayPlan.range.empty)).toBeTruthy();
    expect((screen.getByRole("button", { name: en.dayPlan.range.run }) as HTMLButtonElement).disabled).toBe(true);
  });
});
