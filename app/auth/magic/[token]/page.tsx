import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { MagicRedirect } from "./magic-redirect";

/** No UI: the API verifies the token, sets the session cookie, then redirects. */
export const instant = false;

export default async function MagicLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("auth");
  return (
    <AuthLayout>
      <AuthCard appName={t("appName")} title={t("signIn")} footer={t("inviteOnly")}>
        <MagicRedirect token={token} />
      </AuthCard>
    </AuthLayout>
  );
}
