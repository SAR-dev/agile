import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { safeNext } from "@/lib/auth/redirect";
import { CodeForm } from "./code-form";

const DEMO_EMAIL = "you@example.com";

/** Only a plausible single email is echoed back; everything else uses a safe demo address. */
function safeEmail(value: string | string[] | undefined): string {
  if (typeof value !== "string") return DEMO_EMAIL;
  const trimmed = value.trim();
  if (trimmed.length > 0 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return trimmed;
  return DEMO_EMAIL;
}

export const instant = false;

export default async function LoginCodePage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[]; next?: string | string[] }>;
}) {
  const { email, next } = await searchParams;
  const address = safeEmail(email);

  return (
    <AuthLayout>
      <AuthCard
        appName="Workspace"
        title="Check your email"
        description={
          <>
            Enter the 6-digit code we sent to <span className="font-medium text-foreground">{address}</span>.
          </>
        }
        footer="Access is by invitation only"
      >
        <CodeForm email={address} next={safeNext(next)} />
      </AuthCard>
    </AuthLayout>
  );
}
