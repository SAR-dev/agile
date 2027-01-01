import { z } from "zod";
import { commentOnLinkedPullRequests } from "@/lib/integrations/sync";
import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";

const bodySchema = z.object({
  workspaceId: z.uuid(),
  provider: z.enum(["github", "gitlab"]),
  links: z.array(
    z.object({
      kind: z.enum(["pr", "mr"]),
      externalId: z.string(),
      ticketKey: z.string(),
      state: z.enum(["open", "draft"]).nullable(),
      url: z.string().nullable(),
      detail: z.object({ repository: z.string().optional(), number: z.number().optional() }),
    }),
  ),
});

/** The standalone worker calls this for `git.comment` jobs; not user-facing. */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return Response.json({ error: "Invalid job data" }, { status: 400 });
    const { workspaceId, provider, links } = body.data;
    const result = await commentOnLinkedPullRequests({ workspaceId, provider, event: { devLinks: links } });
    // A non-2xx makes pg-boss retry; comments already posted stay claimed.
    return Response.json(result, { status: result.failed > 0 ? 502 : 200 });
  } catch (error) {
    logger.error({ err: error, requestId }, "git comment job failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const requestId = jobRequestId(request);
  return withJobRequestId(requestId, await run(request, requestId));
}
