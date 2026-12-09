import { describe, expect, it } from "vitest";
import { matchAcceptLanguage, resolveLocale } from "@/i18n/resolve";

describe("resolveLocale", () => {
  it("prefers the stored user setting over the cookie and the browser", () => {
    expect(resolveLocale({ userLocale: "ja", cookie: "en", acceptLanguage: "en-US" })).toBe("ja");
    expect(resolveLocale({ userLocale: "en", cookie: "ja", acceptLanguage: "ja" })).toBe("en");
  });

  it("falls back to the cookie, then Accept-Language, then English", () => {
    expect(resolveLocale({ userLocale: null, cookie: "ja", acceptLanguage: "en" })).toBe("ja");
    expect(resolveLocale({ cookie: null, acceptLanguage: "ja-JP,ja;q=0.9,en;q=0.8" })).toBe("ja");
    expect(resolveLocale({})).toBe("en");
  });

  it("ignores invalid values", () => {
    expect(resolveLocale({ userLocale: "fr", cookie: "de", acceptLanguage: "fr" })).toBe("en");
  });
});

describe("matchAcceptLanguage", () => {
  it("ranks by quality and supports language prefixes", () => {
    expect(matchAcceptLanguage("ja-JP,ja;q=0.9,en;q=0.8")).toBe("ja");
    expect(matchAcceptLanguage("en;q=0.4, ja;q=0.8")).toBe("ja");
    expect(matchAcceptLanguage("fr-FR,fr;q=0.9")).toBeNull();
  });

  it("handles an empty or malformed header", () => {
    expect(matchAcceptLanguage(null)).toBeNull();
    expect(matchAcceptLanguage("")).toBeNull();
    expect(matchAcceptLanguage(";;;q=x")).toBeNull();
  });
});
