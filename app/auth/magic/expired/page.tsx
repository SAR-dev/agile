import Link from "next/link";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";

/**
 * Landing page for a magic link that cannot be used. The API redirects here for a missing, expired, already used
 * or unrecognised token, and deliberately does not say which, so the page cannot leak whether a token ever existed.
 * A static segment wins over `[token]`, so this route never reaches the sign-in handler.
 */
export const instant = false;

export const metadata = { title: "Sign-in link not valid" };

export default function MagicLinkExpiredPage() {
  return (
    <AuthLayout>
      <AuthCard
        appName="Workspace"
        title="This sign-in link isn't valid"
        description="The link has expired or has already been used. Sign-in links work once and only for a short time."
        footer="Access is by invitation only"
      >
        <Button asChild>
          <Link href="/login">Request a new link</Link>
        </Button>
      </AuthCard>
    </AuthLayout>
  );
}
