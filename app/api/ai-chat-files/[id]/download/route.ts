import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db/index";
import { aiChatFiles } from "@/db/schema/ai-chat";
import { projects } from "@/db/schema/projects";
import { chatFileDownloadUrl } from "@/lib/ai/chat-files";
import { jsonFail } from "@/lib/auth/http";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { getCtx } from "@/lib/permissions/ctx";
import { getScoped } from "@/lib/projects/service";

/** Download a chat file. Only its uploader, and only while they can still see its project, if it has one. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);
  // Every refusal reads the same, so a file id tells nothing to anyone else.
  const notFound = () => jsonFail("not_found", "Not found", 404);
  if (!z.string().uuid().safeParse(id).success) return notFound();
  const [file] = await db
    .select({ userId: aiChatFiles.userId, workspaceId: aiChatFiles.workspaceId, projectKey: projects.key })
    .from(aiChatFiles)
    .leftJoin(projects, eq(projects.id, aiChatFiles.projectId))
    .where(eq(aiChatFiles.id, id))
    .limit(1);
  if (file?.userId !== ctx.userId || !file.workspaceId) return notFound();
  try {
    const project = file.projectKey ? await getScoped(ctx, file.workspaceId, file.projectKey) : null;
    const url = await chatFileDownloadUrl({ ctx, workspaceId: file.workspaceId, projectId: project?.id ?? null }, id);
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError || error instanceof ValidationError) return notFound();
    throw error;
  }
}
