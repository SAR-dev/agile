import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { DemoBadge } from "@/components/auth/demo-badge";
import { isDemoMode } from "@/lib/auth/demo";
import { safeNext } from "@/lib/auth/redirect";
import { getSession } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/user";
import * as workspaceService from "@/lib/workspaces/service";
import { TwoFactorForm } from "./two-factor-form";

export const instant = false;

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  // The session exists but is still MFA-pending, so `getCtx()` is unavailable here.
  const session = await getSession();
  const [first, user] = await Promise.all([
    session ? workspaceService.firstWorkspaceForUser(session.userId) : Promise.resolve(null),
    session ? findUserById(session.userId) : Promise.resolve(null),
  ]);
  const { next } = await searchParams;
  const homeHref = safeNext(next) ?? (user?.systemRole === "admin" ? "/admin" : first ? `/w/${first.slug}` : "/w");
  const t = await getTranslations("auth");

  return (
    <AuthLayout>
      {isDemoMode() ? <DemoBadge className="self-center" /> : null}
      <AuthCard appName={t("appName")} title={t("twoFactorTitle")} description={t("twoFactorDescription")} footer={t("inviteOnly")}>
        <TwoFactorForm homeHref={homeHref} />
      </AuthCard>
    </AuthLayout>
  );
}
