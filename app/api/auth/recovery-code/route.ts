import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, sessionFor } from "@/lib/auth/http";
import { clearMfaPending } from "@/lib/auth/session";
import { verifyRecoveryCode } from "@/lib/auth/totp";

const schema = z.object({ code: z.string().trim().min(10).max(20) });
const BAD = "That code wasn't valid. Try again.";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("pending");
  if (!session) return jsonFail("unauthorized", "Two-factor verification is required", 401);

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", BAD);

  try {
    await verifyRecoveryCode(session.userId, body.data.code);
    await clearMfaPending(session.id, session.userId);
    return jsonOk({ ok: true });
  } catch (error) {
    return authError(error);
  }
}
