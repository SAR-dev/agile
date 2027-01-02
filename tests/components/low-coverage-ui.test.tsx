// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { UserMenu } from "@/components/shell/user-menu";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ myWorkspaces: vi.fn(async () => ({ ok: true, data: [] })) }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ ws: "demo" }),
  usePathname: () => "/w/demo",
}));
vi.mock("@/app/actions/project-nav", () => ({ myWorkspacesAction: () => mocks.myWorkspaces() }));

afterEach(() => cleanup());

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("low-coverage UI frames", () => {
  it("opens the account menu and shows navigation entries", async () => {
    render(wrap(<UserMenu user={{ id: "u1", name: "Ada", email: "ada@example.test" }} variant="sidebar" collapsed={false} />));
    const trigger = screen.getByRole("button", { name: en.nav.accountNamed.replace("{name}", "Ada") });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);
    expect(await screen.findByRole("menuitem", { name: en.nav.profile })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: en.nav.feedback })).toBeTruthy();
  });

  it("resends and revokes pending invites", async () => {
    const onResend = vi.fn(() => true);
    const onRevoke = vi.fn(() => true);
    render(
      wrap(
        <PendingInvitesTable
          invites={[{ id: "i1", email: "pending@example.test", role: "member", invitedAt: "2 hours ago" }]}
          onResend={onResend}
          onRevoke={onRevoke}
        />,
      ),
    );
    expect(screen.getByText("pending@example.test")).toBeTruthy();
    const btn = screen.getByRole("button", { name: en.workspace.resendInvitationTo.replace("{email}", "pending@example.test") });
    fireEvent.click(btn);
    await waitFor(() => expect(onResend).toHaveBeenCalledWith("i1"));
    const revoke = screen.getByRole("button", { name: en.workspace.revokeInvitationFor.replace("{email}", "pending@example.test") });
    fireEvent.click(revoke);
    await screen.findByText(en.workspace.revokeInviteTitle);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /Revoke invitation for/ }));
    await waitFor(() => expect(onRevoke).toHaveBeenCalledWith("i1"));
  });
});
