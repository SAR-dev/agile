import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { mockApi } from "@/lib/mock/api";
import { TwoFactorForm } from "./two-factor-form";

export default async function TwoFactorPage() {
  const workspaces = await mockApi.workspaces();
  const homeHref = workspaces[0] ? `/w/${workspaces[0].slug}` : "/";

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
