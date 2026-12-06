import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { LoginForm } from "./login-form";

const APP_NAME = "Workspace";

export const instant = false;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const notice = error === "expired" ? "That link has expired. Sign in with your email." : undefined;

  return (
    <AuthLayout>
      <AuthCard appName={APP_NAME} title="Sign in" footer="Access is by invitation only">
        <LoginForm notice={notice} />
      </AuthCard>
    </AuthLayout>
  );
}
