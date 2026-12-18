/**
 * Demo mode only: hands the sign-in code from the login form to the code page.
 * It lives in sessionStorage (this tab, gone when it closes), never in the URL, so it does not
 * reach history, referrers or server logs. The code is bound to the email it was issued for and
 * is removed the first time it is read.
 */
const KEY = "demo-login-code";
const CODE = /^\d{6}$/;

type Stored = { email: string; code: string };

const normalize = (email: string) => email.trim().toLowerCase();

export function stashDemoCode(email: string, code: string): void {
  if (!CODE.test(code)) return;
  try {
    const value: Stored = { email: normalize(email), code };
    window.sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage blocked: the person types the code from the email flow instead.
  }
}

/** Returns the stored code for `email` and clears it; anything else (other email, bad shape) returns null. */
export function takeDemoCode(email: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (raw === null) return null;
    window.sessionStorage.removeItem(KEY);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { email: storedEmail, code } = parsed as Partial<Stored>;
    if (typeof storedEmail !== "string" || typeof code !== "string") return null;
    return storedEmail === normalize(email) && CODE.test(code) ? code : null;
  } catch {
    return null;
  }
}
