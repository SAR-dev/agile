import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { MagicRedirect } from "./magic-redirect";

/** No UI: the API verifies the token, sets the session cookie, then redirects. */
export const instant = false;

export default async function MagicLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthLayout>
      <AuthCard appName="Workspace" title="Sign in" footer="Access is by invitation only">
        <MagicRedirect token={token} />
      </AuthCard>
    </AuthLayout>
  );
}
