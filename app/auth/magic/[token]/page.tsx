import { redirect } from "next/navigation";

/** Prototype token; a real handler verifies a single-use, short-lived hash server-side. */
const VALID_DEMO_TOKENS = new Set(["magic-demo-token"]);

export const instant = false;

export default async function MagicLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  if (VALID_DEMO_TOKENS.has(token)) {
    redirect("/login/2fa");
  }

  redirect("/login?error=expired");
}
