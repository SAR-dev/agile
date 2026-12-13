import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DockerDocs } from "@/components/marketing/docker-docs";
import { getSession } from "@/lib/auth/session";

/**
 * Public docs page: how the Docker stack fits together and how to customize it. Reachable signed out
 * (proxy.ts only guards /w, /admin and /account). Linked from the "Run it locally" section of the
 * full marketing page; the minimal Docker landing intentionally does not link here.
 */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dockerDocs");
  return { title: t("metadata.title"), description: t("metadata.description") };
}

/** The language switcher is for signed-out visitors: a signed-in user's stored language wins over the cookie. */
export default async function DockerDocsPage() {
  const session = await getSession();
  return <DockerDocs signedIn={Boolean(session)} />;
}
