import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { safeNext } from "@/lib/auth/redirect";
import { LoginForm } from "./login-form";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const { error, next } = await searchParams;
  const t = await getTranslations("auth");
  const notice = error === "expired" ? t("linkExpired") : undefined;

  return (
    <AuthLayout>
      <AuthCard appName={t("appName")} title={t("signIn")} footer={t("inviteOnly")}>
        <LoginForm notice={notice} next={safeNext(next)} />
      </AuthCard>
    </AuthLayout>
  );
}
