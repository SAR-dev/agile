import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { getSession } from "@/lib/auth/session";
import { TwoFactorForm } from "./two-factor-form";

export const instant = false;

export default async function TwoFactorPage() {
  // The session exists but is still MFA-pending, so `getCtx()` is unavailable
  // here. Never resolve workspace or admin details before MFA completes (F7).
  await getSession();
  const t = await getTranslations("auth");

  return (
    <AuthLayout>
      <AuthCard appName={t("appName")} title={t("twoFactorTitle")} description={t("twoFactorDescription")} footer={t("inviteOnly")}>
        <TwoFactorForm />
      </AuthCard>
    </AuthLayout>
  );
}
