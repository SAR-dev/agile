import { defaultLocale, isLocale, type Locale } from "./config";

/**
 * Picks the best supported locale from an `Accept-Language` header.
 * `ja-JP,ja;q=0.9,en;q=0.8` resolves to `ja`, `fr` resolves to null.
 */
export function matchAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranges = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return { tag: tag?.trim().toLowerCase() ?? "", q: Number.isNaN(q) ? 0 : q, index };
    })
    .filter((range) => range.tag.length > 0 && range.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of ranges) {
    const language = tag.split("-")[0];
    if (isLocale(language)) return language;
  }
  return null;
}

/**
 * Locale precedence: the signed-in user's stored setting, then the cookie,
 * then the best match of the browser's Accept-Language, then English.
 */
export function resolveLocale(input: { userLocale?: string | null; cookie?: string | null; acceptLanguage?: string | null }): Locale {
  if (isLocale(input.userLocale)) return input.userLocale;
  if (isLocale(input.cookie)) return input.cookie;
  return matchAcceptLanguage(input.acceptLanguage) ?? defaultLocale;
}
