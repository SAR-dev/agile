import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { safeNext } from "@/lib/auth/redirect";
import { CodeForm } from "./code-form";

const FALLBACK_EMAIL = "you@example.com";

/** Only a plausible single email is echoed back; everything else uses a safe placeholder address. */
function safeEmail(value: string | string[] | undefined): string {
  if (typeof value !== "string") return FALLBACK_EMAIL;
  const trimmed = value.trim();
  if (trimmed.length > 0 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return trimmed;
  return FALLBACK_EMAIL;
}

export const instant = false;

export default async function LoginCodePage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[]; next?: string | string[] }>;
}) {
  const { email, next } = await searchParams;
  const address = safeEmail(email);
  const t = await getTranslations("auth");

  return (
    <AuthLayout>
      <AuthCard
        appName={t("appName")}
        title={t("checkEmail")}
        description={t.rich("codeSentTo", {
          email: address,
          strong: (chunks: ReactNode) => <span className="font-medium text-foreground">{chunks}</span>,
        })}
        footer={t("inviteOnly")}
      >
        <CodeForm email={address} next={safeNext(next)} />
      </AuthCard>
    </AuthLayout>
  );
}
