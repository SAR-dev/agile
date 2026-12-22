import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { DemoBanner } from "@/components/auth/demo-banner";
import { Button } from "@/components/ui/button";
import { DEMO_ACCOUNTS, isDemoMode } from "@/lib/auth/demo";
import { oidcConfig } from "@/lib/auth/oidc";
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
  const notice = error === "expired" ? t("linkExpired") : error === "oidc_failed" ? t("oidcFailed") : undefined;
  const safe = safeNext(next);
  const demo = isDemoMode();

  return (
    <>
      {demo ? <DemoBanner /> : null}
      <AuthLayout>
        <AuthCard appName={t("appName")} title={t("signIn")} footer={t("inviteOnly")}>
          <LoginForm notice={notice} next={safe} demoRoles={demo ? DEMO_ACCOUNTS : undefined} />
          {oidcConfig() ? (
            <Button asChild variant="secondary" className="mt-4 w-full">
              <a href={`/api/auth/oidc/login${safe ? `?next=${encodeURIComponent(safe)}` : ""}`}>{t("ssoSignIn")}</a>
            </Button>
          ) : null}
        </AuthCard>
      </AuthLayout>
    </>
  );
}
