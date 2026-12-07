import { NextResponse } from "next/server";
import * as service from "@/lib/attachments/service";
import { jsonFail } from "@/lib/auth/http";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Download an attachment. Checks the caller's workspace permission, then
 * 302-redirects to a short-lived presigned URL — the bucket itself is never
 * addressable by users.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  try {
    const url = await service.downloadUrl(ctx, id);
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ValidationError) return jsonFail("not_found", "Not found", 404);
    if (error instanceof ForbiddenError) return jsonFail("forbidden", "Forbidden", 403);
    throw error;
  }
}
