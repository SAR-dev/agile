import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonFail } from "@/lib/auth/http";
import { NotFoundError } from "@/lib/errors";
import { photoDownloadUrl } from "@/lib/feedback/photos";
import { getCtx } from "@/lib/permissions/ctx";

/** Redirects a signed-in user to a short-lived presigned URL. `?thumb=1` serves the thumbnail, `?download=1` saves the file. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  if (!z.uuid().safeParse(id).success) return jsonFail("not_found", "Not found", 404);
  try {
    const query = new URL(request.url).searchParams;
    const url = await photoDownloadUrl(ctx, id, { thumb: query.get("thumb") === "1", download: query.get("download") === "1" });
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (error instanceof NotFoundError) return jsonFail("not_found", "Not found", 404);
    throw error;
  }
}
