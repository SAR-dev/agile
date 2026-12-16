import { env } from "@/lib/env";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Runtime draw.io embed configuration for the editor overlay: the browser
 * must learn DIAGRAMS_URL at request time (the self-host image is prebuilt,
 * so a NEXT_PUBLIC_ build-time value would freeze it), the same precedent as
 * instance branding in lib/env.ts. Session-gated, like the announcement
 * banner endpoint; exposes only the configured URL (or null).
 */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ url: null }, { status: 401 });
  return Response.json({ url: env.DIAGRAMS_URL ?? null });
}
