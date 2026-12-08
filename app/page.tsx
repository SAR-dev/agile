import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/marketing/landing-page";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Root route. Signed-in people go straight to their workspaces; everyone else sees the public marketing page.
 * The app stays invitation only, so the page links to /login and never offers signup.
 */
export const instant = false;

export const metadata: Metadata = {
  title: "Workspace — issues, sprints and a wiki",
  description: "A lightweight, self-hosted Jira and wiki for teams. Invitation only.",
};

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) redirect("/w");
  return <LandingPage />;
}
