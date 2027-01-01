// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectSettingsTabs } from "@/app/w/[ws]/p/[key]/settings/project-settings-tabs";
import { useUnsavedGuard } from "@/app/w/[ws]/p/[key]/settings/use-unsaved-guard";
import en from "@/messages/en.json";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/w/acme/p/ENG/settings",
}));

afterEach(() => {
  cleanup();
  push.mockClear();
});

function DirtyProbe() {
  useUnsavedGuard(true);
  return <span>form</span>;
}

function TwoForms({ second }: { second: boolean }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectSettingsTabs workspaceSlug="acme" projectKey="ENG" active="general" tabs={[{ id: "members", label: "Members" }]}>
        <DirtyProbe />
        {second ? <DirtyProbe /> : null}
      </ProjectSettingsTabs>
    </NextIntlClientProvider>
  );
}

describe("ProjectSettingsTabs", () => {
  it("links tabs by URL and marks the active one", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectSettingsTabs
          workspaceSlug="acme"
          projectKey="ENG"
          active="general"
          tabs={[
            { id: "general", label: "General" },
            { id: "members", label: "Members" },
          ]}
        >
          <span>body</span>
        </ProjectSettingsTabs>
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("link", { name: "General" }).getAttribute("href")).toBe("/w/acme/p/ENG/settings");
    const members = screen.getByRole("link", { name: "Members" });
    expect(members.getAttribute("href")).toBe("/w/acme/p/ENG/settings?tab=members");
    expect(screen.getByRole("link", { name: "General" }).getAttribute("aria-current")).toBe("page");
    expect(members.getAttribute("aria-current")).toBeNull();
  });

  it("asks before switching tabs with unsaved work and navigates on confirm", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectSettingsTabs
          workspaceSlug="acme"
          projectKey="ENG"
          active="general"
          tabs={[
            { id: "general", label: "General" },
            { id: "members", label: "Members" },
          ]}
        >
          <DirtyProbe />
        </ProjectSettingsTabs>
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Members" }));
    expect(await screen.findByText(en.projectSettings.unsavedChangesTitle)).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: en.projectSettings.leaveTab }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/w/acme/p/ENG/settings?tab=members"));
  });

  it("keeps guarding while one of two dirty forms is still unsaved", () => {
    const view = render(<TwoForms second />);
    view.rerender(<TwoForms second={false} />);
    fireEvent.click(screen.getByRole("link", { name: "Members" }));
    expect(screen.getByText(en.projectSettings.unsavedChangesTitle)).toBeTruthy();
  });
});
