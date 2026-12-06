import { z } from "zod";
import { jsonFail, jsonOk, originGuard, parseBody, sessionFor } from "@/lib/auth/http";
import { listSessions, revokeAllExcept, revokeSession } from "@/lib/auth/session";

const schema = z.object({ id: z.uuid() });
const unauthorized = () => jsonFail("unauthorized", "Sign in required", 401);

export async function GET() {
  const session = await sessionFor("verified");
  if (!session) return unauthorized();
  return jsonOk({ sessions: await listSessions(session.userId) });
}

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;
  const session = await sessionFor("verified");
  if (!session) return unauthorized();

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "Invalid session id");
  const sessions = await listSessions(session.userId);
  if (!sessions.some((row) => row.id === body.data.id)) return jsonFail("not_found", "Session not found", 404);

  await revokeSession(body.data.id);
  return jsonOk({ ok: true });
}

/** Sign out of every other device. */
export async function DELETE(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;
  const session = await sessionFor("verified");
  if (!session) return unauthorized();

  await revokeAllExcept(session.userId, session.id);
  return jsonOk({ ok: true });
}
