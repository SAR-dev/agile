import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { acceptInvite } from "@/lib/auth/invites";
import { setSessionCookie } from "@/lib/auth/session";

const schema = z.object({
  token: z.string().min(1),
  name: z.string().trim().min(1).max(80),
});

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "Enter your name (1-80 characters).");

  try {
    const result = await acceptInvite(body.data.token, body.data.name);
    await setSessionCookie(result.sessionToken);
    return jsonOk({ userId: result.userId, workspaceId: result.workspaceId });
  } catch (error) {
    return authError(error);
  }
}
