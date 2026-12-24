// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminWorkspacesClient } from "@/app/admin/workspaces/admin-workspaces-client";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/admin", () => ({
  adminCreateWorkspaceAction: vi.fn(),
  adminResendSetupEmailAction: vi.fn(),
  adminSetWorkspaceArchivedAction: vi.fn(),
  adminSetWorkspaceQuotaAction: vi.fn(),
}));

afterEach(() => cleanup());

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={{ admin: en.admin, common: en.common, errors: en.errors }}>
    {ui}
  </NextIntlClientProvider>
);

const base = {
  archived: false,
  canOpen: false,
  setupPending: false,
  quotaBytes: null as number | null,
  members: 1,
  projects: 0,
  issues: 0,
  storageBytes: 0,
};

describe("admin workspaces owners column", () => {
  it("lists the owners of each workspace", () => {
    render(
      wrap(
        <AdminWorkspacesClient
          workspaces={[
            {
              ...base,
              id: "1",
              slug: "acme",
              name: "Acme",
              owners: [{ name: "Ada Lovelace", email: "ada@example.test", status: "active" }],
            },
          ]}
        />,
      ),
    );

    expect(screen.getByRole("columnheader", { name: "Owners" })).toBeTruthy();
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
    // The email rides as a tooltip, not as a second line in the row.
    expect(screen.queryByText("ada@example.test")).toBeNull();
    expect(screen.queryByText(en.admin.noOwner)).toBeNull();
  });

  it("flags a workspace whose only owner is deactivated, and counts the others", () => {
    const owners = [
      { name: "Ada Lovelace", email: "ada@example.test", status: "deactivated" as const },
      { name: "Alan Turing", email: "alan@example.test", status: "systemAdmin" as const },
    ];
    render(wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "3", slug: "old", name: "Old", owners }]} />));

    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText(en.admin.noOwner)).toBeTruthy();
  });

  it("flags a workspace with no owner instead of showing an empty cell", () => {
    render(wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "2", slug: "ghost", name: "Ghost", owners: [] }]} />));

    expect(screen.getByText(en.admin.noOwner)).toBeTruthy();
  });
});
