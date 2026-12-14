import { NextResponse } from "next/server";
import { downloadUrl } from "@/lib/attachments/download";
import { jsonFail } from "@/lib/auth/http";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Download an attachment. Checks the caller's workspace permission, then
 * 302-redirects to a short-lived presigned URL — the bucket itself is never
 * addressable by users. `?thumb=1` serves the preview thumbnail, `?download=1`
 * forces a download of the stored file instead of inline rendering.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  try {
    const params = new URL(request.url).searchParams;
    const thumb = params.get("thumb") === "1";
    // ?download=1 forces a save-to-disk disposition (the lightbox "Download original" button).
    const download = params.get("download") === "1";
    const url = await downloadUrl(ctx, id, { thumb, download });
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ValidationError) return jsonFail("not_found", "Not found", 404);
    if (error instanceof ForbiddenError) return jsonFail("forbidden", "Forbidden", 403);
    throw error;
  }
}
