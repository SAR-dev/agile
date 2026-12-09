import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { safeNext } from "@/lib/auth/redirect";
import { getSession } from "@/lib/auth/session";
import * as workspaceService from "@/lib/workspaces/service";
import { TwoFactorForm } from "./two-factor-form";

export const instant = false;

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  // The session exists but is still MFA-pending, so `getCtx()` is unavailable here.
  const session = await getSession();
  const first = session ? await workspaceService.firstWorkspaceForUser(session.userId) : null;
  const { next } = await searchParams;
  const homeHref = safeNext(next) ?? (first ? `/w/${first.slug}` : "/w");

  return (
    <AuthLayout>
      <AuthCard
        appName="Workspace"
        title="Two-factor authentication"
        description="Enter the code from your authenticator app to finish signing in."
        footer="Access is by invitation only"
      >
        <TwoFactorForm homeHref={homeHref} />
      </AuthCard>
    </AuthLayout>
  );
}
