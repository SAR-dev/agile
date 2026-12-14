import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonFail } from "@/lib/auth/http";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { getCtx } from "@/lib/permissions/ctx";
import { readProjectIcon } from "@/lib/projects/icon-service";

/** An uploaded project icon, served to members who can see the project. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  if (!z.uuid().safeParse(id).success) return jsonFail("not_found", "Not found", 404);
  try {
    const icon = await readProjectIcon(ctx, id, request.headers.get("if-none-match"));
    const headers = { ETag: icon.etag, "Cache-Control": "private, max-age=60" };
    if (!icon.body) return new NextResponse(null, { status: 304, headers });
    return new NextResponse(new Uint8Array(icon.body), {
      headers: { ...headers, "Content-Type": icon.contentType, "Content-Disposition": "inline" },
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return jsonFail("not_found", "Not found", 404);
    throw error;
  }
}
