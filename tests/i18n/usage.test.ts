import { describe, expect, it } from "vitest";
import { checkTranslationUsage, findMissingKeys } from "../../scripts/check-i18n";

const EN_KEYS = new Set(["nav.breadcrumb", "common.more", "auth.signIn"]);

describe("translation-usage check", () => {
  it("flags literal calls whose namespace + key is missing from the catalog", () => {
    const source = `
      export function BackButton() {
        const ta = useTranslations("auth");
        return <button>{ta("back")}</button>;
      }`;
    const found = findMissingKeys("example.tsx", source, EN_KEYS);
    expect(found.map((item) => [item.key, item.line])).toEqual([["auth.back", 4]]);
  });

  it("resolves the same variable name per scope (no false positives)", () => {
    const source = `
      export function Crumb() {
        const t = useTranslations("nav");
        return <nav aria-label={t("breadcrumb")} />;
      }
      export function More() {
        const t = useTranslations("common");
        return <span>{t("more")}</span>;
      }`;
    expect(findMissingKeys("example.tsx", source, EN_KEYS)).toEqual([]);
  });

  it("inherits bindings in nested callbacks and checks t.rich, but skips dynamic calls and parameters", () => {
    const source = `
      export function Example({ t }: { t: (key: string) => string }) {
        const ta = useTranslations("auth");
        return (
          <div>
            {["x"].map(() => ta("signIn"))}
            {ta.rich("missingRich", { b: (c) => c })}
            {ta(\`dyn.\${1}\`)}
            {t("anything")}
          </div>
        );
      }`;
    const found = findMissingKeys("example.tsx", source, EN_KEYS);
    expect(found.map((item) => item.key)).toEqual(["auth.missingRich"]);
  });

  // Scans every source file; on a loaded CI runner that exceeds the 5s default.
  it("has no missing translation keys anywhere in the codebase", () => {
    expect(checkTranslationUsage()).toEqual([]);
  }, 30_000);
});
