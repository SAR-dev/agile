import { authError, jsonFail, jsonOk, originGuard, sessionFor } from "@/lib/auth/http";
import { setupTotp } from "@/lib/auth/totp";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("verified");
  if (!session) return jsonFail("unauthorized", "Sign in required", 401);

  try {
    return jsonOk(await setupTotp(session.userId));
  } catch (error) {
    return authError(error);
  }
}
