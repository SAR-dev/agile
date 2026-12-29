// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportFilterBar } from "@/components/reports/report-filter-bar";
import messages from "@/messages/en.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

function renderBar(projectKey?: string) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ReportFilterBar
        workspaceSlug="acme"
        projectKey={projectKey}
        view="throughput"
        projects={[{ value: "ENG", label: "ENG · Engineering" }]}
        types={[{ value: "bug", label: "Bug" }]}
        people={[]}
        initial={{ project: "", type: "bug", assignee: "", from: "2026-01-01", to: "2026-02-01" }}
      />
    </NextIntlClientProvider>,
  );
}

const openSheet = () => fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

describe("ReportFilterBar", () => {
  it("has no project selector on a project page and stays there on apply", () => {
    renderBar("ENG");
    openSheet();
    expect(document.querySelector("#report-project")).toBeNull();
    expect(document.querySelector("#report-type")).not.toBeNull();
    apply();
    expect(push).toHaveBeenCalledWith("/w/acme/p/ENG/reports?view=throughput&type=bug&from=2026-01-01&to=2026-02-01");
  });

  it("stays on the project page when filters are cleared", () => {
    renderBar("ENG");
    fireEvent.click(screen.getByRole("button", { name: messages.filters.clearAll }));
    expect(push).toHaveBeenCalledWith("/w/acme/p/ENG/reports?view=throughput");
  });

  it("keeps the project selector on the workspace page", () => {
    renderBar();
    openSheet();
    expect(document.querySelector("#report-project")).not.toBeNull();
    apply();
    expect(push).toHaveBeenCalledWith("/w/acme/reports?view=throughput&type=bug&from=2026-01-01&to=2026-02-01");
  });
});
