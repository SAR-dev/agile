import { jsonOk, originGuard } from "@/lib/auth/http";
import { clearSessionCookie, getSession, revokeSession } from "@/lib/auth/session";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await getSession();
  if (session) await revokeSession(session.id);
  await clearSessionCookie();
  return jsonOk({ ok: true });
}
