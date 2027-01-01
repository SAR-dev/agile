// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import en from "@/messages/en.json";

afterEach(() => cleanup());

describe("ProjectPageHeader", () => {
  it("shows the active sidebar label, icon and badge, vertically centered", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectPageHeader
          section="triage"
          nav={(key: string) => en.nav[key as keyof typeof en.nav] ?? key}
          workspaceSlug="demo"
          projectKey="ENG"
          triage={{ enabled: true, count: 4 }}
          meta="4 items"
        />
      </NextIntlClientProvider>,
    );
    const header = container.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(header.className).toContain("h-14");
    expect(header.className).toContain("items-center");
    expect(screen.getByRole("heading", { level: 1, name: en.nav.triage })).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByText("4 items")).toBeTruthy();
    expect(header.querySelector("svg")).toBeTruthy();
  });
});
