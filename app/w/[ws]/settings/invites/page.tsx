import { Info } from "lucide-react";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { formatDate, mockApi } from "@/lib/mock/api";
import { InvitesClient } from "./invites-client";

const DAILY_LIMIT = 10;

export const instant = false;

export default async function InvitesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const invites = await mockApi.invites(workspace.id);
  const pending = invites
    .filter((invite) => invite.state === "pending")
    .map((invite) => ({
      id: invite.id,
      email: invite.email,
      role: invite.role,
      invitedAt: `Sent ${formatDate(invite.sentAt)} · expires ${formatDate(invite.expiresAt)}`,
    }));
  const history = invites.flatMap((invite) => {
    if (invite.state === "pending") return [];
    return [
      {
        id: invite.id,
        email: invite.email,
        role: invite.role,
        state: invite.state,
        invitedBy: invite.invitedBy.name,
        sentAt: formatDate(invite.sentAt),
      },
    ];
  });

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "invites" }));

  return (
    <AppFrame workspace={workspace} section="settings" breadcrumb={["Settings", "Invites"]} sidebarItems={sidebarItems}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader title="Invites" meta={`${pending.length} pending`} />
        {workspace.role !== "owner" ? <ReadOnlyBanner /> : null}

        <InvitesClient
          pending={pending}
          history={history}
          dailyUsed={pending.length}
          dailyLimit={DAILY_LIMIT}
          demoLink="/invite/invite-demo-token"
          readOnly={workspace.role !== "owner"}
        />
      </div>
    </AppFrame>
  );
}

function ReadOnlyBanner() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-muted-foreground" role="status">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Only owners can change workspace settings. You can read everything here, but nothing can be saved.</span>
    </div>
  );
}
