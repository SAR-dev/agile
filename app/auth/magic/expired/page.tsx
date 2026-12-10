import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthCard, AuthLayout } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";

/**
 * Landing page for a magic link that cannot be used. The API redirects here for a missing, expired, already used
 * or unrecognised token, and deliberately does not say which, so the page cannot leak whether a token ever existed.
 * A static segment wins over `[token]`, so this route never reaches the sign-in handler.
 */
export const instant = false;

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("magicExpiredMetadataTitle") };
}

export default async function MagicLinkExpiredPage() {
  const t = await getTranslations("auth");
  return (
    <AuthLayout>
      <AuthCard appName={t("appName")} title={t("magicExpiredTitle")} description={t("magicExpiredDescription")} footer={t("inviteOnly")}>
        <Button asChild>
          <Link href="/login">{t("requestNewLink")}</Link>
        </Button>
      </AuthCard>
    </AuthLayout>
  );
}
