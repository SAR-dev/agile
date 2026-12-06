import { redirect } from "next/navigation";

/** No UI: the API verifies the token, sets the session cookie, then redirects. */
export const instant = false;

export default async function MagicLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/api/auth/magic?token=${encodeURIComponent(token)}`);
}
