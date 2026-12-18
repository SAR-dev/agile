import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { DemoBadge } from "@/components/auth/demo-badge";
import { Button } from "@/components/ui/button";
import { isDemoMode } from "@/lib/auth/demo";
import { getPendingInvite } from "@/lib/auth/invites";
import { InviteForm } from "./invite-form";

export const instant = false;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const invite = await getPendingInvite(token);
  const t = await getTranslations("auth");
  const badge = isDemoMode() ? <DemoBadge className="self-center" /> : null;

  if (!invite) {
    return (
      <AuthLayout>
        {badge}
        <AuthCard
          appName={t("appName")}
          title={t("inviteInvalidTitle")}
          description={t("inviteInvalidDescription")}
          footer={t("inviteOnly")}
        >
          <Button asChild variant="secondary" className="w-full">
            <Link href="/login">{t("goToSignIn")}</Link>
          </Button>
        </AuthCard>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      {badge}
      <AuthCard
        appName={t("appName")}
        title={t("joinTitle", { workspace: invite.workspaceName })}
        description={t("joinDescription", { inviter: invite.inviterName, workspace: invite.workspaceName })}
        footer={t("inviteOnly")}
      >
        <InviteForm token={token} email={invite.email} homeHref="/w" />
      </AuthCard>
    </AuthLayout>
  );
}
