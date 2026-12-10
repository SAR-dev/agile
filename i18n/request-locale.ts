import { localeCookie } from "./config";
import { resolveLocale } from "./resolve";

/**
 * Locale for emails sent before sign-in: the NEXT_LOCALE cookie, then
 * Accept-Language. The signed-in user's stored setting is not read because a
 * sign-in code may be requested from a device the person has never used.
 */
export function localeFromRequest(request: Request) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const match = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${localeCookie}=`));
  const cookie = match ? decodeURIComponent(match.slice(localeCookie.length + 1)) : null;
  return resolveLocale({ cookie, acceptLanguage: request.headers.get("accept-language") });
}
