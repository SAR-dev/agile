// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminWorkspacesClient } from "@/app/admin/workspaces/admin-workspaces-client";
import en from "@/messages/en.json";

const { setOwnerAction } = vi.hoisted(() => ({ setOwnerAction: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/admin", () => ({
  adminCreateWorkspaceAction: vi.fn(),
  adminResendSetupEmailAction: vi.fn(),
  adminSetWorkspaceArchivedAction: vi.fn(),
  adminSetWorkspaceOwnerAction: setOwnerAction,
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
  tickets: 0,
  storageBytes: 0,
};

describe("admin workspaces owners column", () => {
  it("lists the owners of each workspace", () => {
    const { container } = render(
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
    expect(container.querySelector("[data-mobile-owners]")).toBeNull();
    // The email rides as a tooltip, not as a second line in the row.
    expect(screen.queryByText("ada@example.test")).toBeNull();
    expect(screen.queryByText(en.admin.noOwner)).toBeNull();
  });

  it("flags a workspace whose only owner is deactivated, and counts the others", () => {
    const owners = [
      { name: "Ada Lovelace", email: "ada@example.test", status: "deactivated" as const },
      { name: "Alan Turing", email: "alan@example.test", status: "systemAdmin" as const },
    ];
    const { container } = render(wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "3", slug: "old", name: "Old", owners }]} />));

    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText(en.admin.noOwner)).toBeTruthy();
    expect(container.querySelector("[data-mobile-owners]")).toBeNull();
  });

  it("flags a workspace with no owner instead of showing an empty cell", () => {
    const { container } = render(
      wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "2", slug: "ghost", name: "Ghost", owners: [] }]} />),
    );

    expect(screen.getByText(en.admin.noOwner)).toBeTruthy();
    expect(container.querySelector("[data-mobile-owners]")).toBeNull();
  });

  it("lets a system admin appoint a new owner from the row menu", async () => {
    setOwnerAction.mockResolvedValue({ ok: true, data: { email: "new@example.test", slug: "acme", created: false } });
    render(wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "1", slug: "acme", name: "Acme", owners: [] }]} />));

    fireEvent.keyDown(screen.getByRole("button", { name: "More actions for Acme" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.admin.setOwner }));

    fireEvent.change(screen.getByLabelText(en.admin.ownerEmail), { target: { value: "new@example.test" } });
    fireEvent.change(screen.getByLabelText(en.admin.ownerName), { target: { value: "New Owner" } });
    fireEvent.click(screen.getByRole("button", { name: en.admin.setOwnerSubmit }));

    await waitFor(() => expect(setOwnerAction).toHaveBeenCalledWith({ slug: "acme", email: "new@example.test", name: "New Owner" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows a field error and keeps the dialog open when the owner is refused", async () => {
    setOwnerAction.mockResolvedValue({
      ok: false,
      error: { code: "validation", message: "System admin", fields: { email: "systemAdmin" } },
    });
    render(wrap(<AdminWorkspacesClient workspaces={[{ ...base, id: "1", slug: "acme", name: "Acme", owners: [] }]} />));

    fireEvent.keyDown(screen.getByRole("button", { name: "More actions for Acme" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.admin.setOwner }));

    fireEvent.change(screen.getByLabelText(en.admin.ownerEmail), { target: { value: "admin@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: en.admin.setOwnerSubmit }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
