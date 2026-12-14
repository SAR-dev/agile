import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MinimalLanding } from "@/components/marketing/minimal-landing";
import { brandDescription, brandTitle } from "@/lib/branding";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Docker-only root route template (LANDING_MODE=minimal in docker/Dockerfile).
 * The builder copies this file over app/page.tsx before `pnpm build`, so
 * Docker images ship the minimal landing page instead of the full marketing
 * page. Keep the auth redirect and metadata in sync with app/page.tsx —
 * only the rendered component differs.
 */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return { title: brandTitle(t("metadata.title")), description: brandDescription(t("metadata.description")) };
}

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) redirect("/w");
  return <MinimalLanding />;
}
