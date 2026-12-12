import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LandingPage } from "@/components/marketing/landing-page";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Root route. Signed-in people go straight to their workspaces; everyone else sees the public marketing page.
 * The app stays invitation only, so the page links to /login and never offers signup.
 * Docker images (LANDING_MODE=minimal) build a minimal variant of this page instead —
 * see docker/landing/page.minimal.tsx; keep the two in sync.
 */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return { title: t("metadata.title"), description: t("metadata.description") };
}

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) redirect("/w");
  return <LandingPage />;
}
