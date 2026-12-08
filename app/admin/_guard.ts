import { notFound, redirect } from "next/navigation";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";

export async function requireAdminPage(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (!isSystemAdmin(ctx)) notFound();
  return ctx;
}
