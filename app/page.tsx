import { redirect } from "next/navigation";
import { getCtx } from "@/lib/permissions/ctx";

/** Invitation-only app: no public landing page, so the root just routes home. */
export const instant = false;

export default async function Home() {
  const ctx = await getCtx();
  redirect(ctx ? "/w" : "/login");
}
