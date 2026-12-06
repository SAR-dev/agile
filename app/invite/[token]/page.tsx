import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { mockApi } from "@/lib/mock/api";
import type { PendingInvite } from "@/lib/mock/types";
import { InviteForm } from "./invite-form";

const APP_NAME = "Workspace";

const ERROR_COPY: Record<PendingInvite["state"] | "invalid", { title: string; message: string }> = {
  valid: { title: "This invite is no longer valid", message: "This link cannot be used." },
  expired: { title: "This invite has expired", message: "Invite links are valid for seven days." },
  revoked: { title: "This invite was revoked", message: "The workspace owner cancelled this invitation." },
  accepted: { title: "This invite was already used", message: "This invitation has already been accepted." },
  invalid: { title: "This invite link is invalid", message: "We couldn't find an invitation for this link." },
};

export const instant = false;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await mockApi.pendingInvite(token);

  if (invite?.state !== "valid") {
    const state = invite?.state ?? "invalid";
    const copy = ERROR_COPY[state];
    return (
      <AuthLayout>
        <AuthCard appName={APP_NAME} title={copy.title} description={copy.message} footer="Ask the workspace owner for a new invite">
          <Button asChild variant="secondary" className="w-full">
            <a href="/login">Go to sign in</a>
          </Button>
        </AuthCard>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthCard
        appName={invite.workspace.name}
        title={`Join ${invite.workspace.name}`}
        description={
          <>
            {invite.inviter.name} invited you to join {invite.workspace.name}.
          </>
        }
        footer="Access is by invitation only"
      >
        <InviteForm email={invite.email} homeHref={`/w/${invite.workspace.slug}`} />
      </AuthCard>
    </AuthLayout>
  );
}
