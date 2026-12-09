/** Only same-origin absolute paths are accepted, so `next` cannot become an open redirect. */
export function safeNext(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value;
}

/** Sign-in URL that returns the visitor to `target` afterwards. */
export function loginHref(target: string): string {
  return `/login?next=${encodeURIComponent(target)}`;
}
