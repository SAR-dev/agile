import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonFail } from "@/lib/auth/http";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { getCtx } from "@/lib/permissions/ctx";
import { readAvatar } from "@/lib/profile/avatar-service";

/** A user's uploaded photo, served to the user and to people who share a workspace with them. */
export async function GET(request: Request, { params }: { params: Promise<{ userId: string }> }): Promise<Response> {
  const { userId } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  if (!z.uuid().safeParse(userId).success) return jsonFail("not_found", "Not found", 404);
  try {
    const avatar = await readAvatar(ctx, userId, request.headers.get("if-none-match"));
    const headers = { ETag: avatar.etag, "Cache-Control": "private, max-age=60" };
    if (!avatar.body) return new NextResponse(null, { status: 304, headers });
    return new NextResponse(new Uint8Array(avatar.body), {
      headers: { ...headers, "Content-Type": avatar.contentType, "Content-Disposition": "inline" },
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return jsonFail("not_found", "Not found", 404);
    throw error;
  }
}
