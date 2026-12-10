import { defaultLocale, type Locale } from "@/i18n/config";
import * as email from "@/lib/email";
import { env } from "@/lib/env";

/**
 * The email helper changed shape during the build; support both the
 * (email, code, magicToken) contract and the input-object implementation.
 */
export async function sendLoginCode(address: string, code: string, magicToken: string, locale: Locale = defaultLocale): Promise<void> {
  const magicLink = `${env.APP_URL}/api/auth/magic?token=${encodeURIComponent(magicToken)}`;
  const send = email.sendLoginCodeEmail;
  if (send.length >= 3) {
    const threeArgs = send as unknown as (to: string, value: string, token: string) => Promise<void>;
    await threeArgs(address, code, magicToken);
    return;
  }
  await send(address, { code, magicLink, expiresInMinutes: 10, locale });
}
