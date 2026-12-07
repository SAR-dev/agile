import Link from "next/link";
import { connection } from "next/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { getPendingInvite } from "@/lib/auth/invites";
import { InviteForm } from "./invite-form";

const APP_NAME = "Workspace";

export const instant = false;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const invite = await getPendingInvite(token);

  if (!invite) {
    return (
      <AuthLayout>
        <AuthCard
          appName={APP_NAME}
          title="This invite link is invalid"
          description="It may have expired, been revoked, or already been used. Ask the workspace owner for a new invite."
          footer="Access is by invitation only"
        >
          <Button asChild variant="secondary" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </AuthCard>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthCard
        appName={APP_NAME}
        title={`Join ${invite.workspaceName}`}
        description={`${invite.inviterName} invited you to join ${invite.workspaceName}.`}
        footer="Access is by invitation only"
      >
        <InviteForm token={token} email={invite.email} homeHref="/w" />
      </AuthCard>
    </AuthLayout>
  );
}
