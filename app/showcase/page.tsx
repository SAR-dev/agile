import { getSession } from "@/lib/auth/session";
import { Showcase } from "./showcase-client";

export const instant = false;

/** The language switcher is for signed-out visitors: a signed-in user's stored language wins over the cookie. */
export default async function ShowcasePage() {
  const session = await getSession();
  return <Showcase signedIn={Boolean(session)} />;
}
