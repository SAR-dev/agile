"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { setLocaleCookieAction } from "@/app/actions/locale";
import { locales } from "@/i18n/config";

/**
 * Language toggle for signed-out pages. It writes only the cookie: the signed-in
 * user's stored setting (set on Account → Profile) always wins over it.
 */
export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (value: string) => {
    startTransition(async () => {
      const result = await setLocaleCookieAction({ locale: value });
      if (!result.ok) return;
      document.documentElement.lang = value;
      router.refresh();
    });
  };

  return (
    <fieldset className="flex items-center justify-center gap-1 text-xs text-muted-foreground" disabled={pending}>
      <legend className="sr-only">{t("language")}</legend>
      {locales.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => choose(value)}
          aria-pressed={locale === value}
          className={
            locale === value ? "rounded px-2 py-1 font-medium text-foreground" : "rounded px-2 py-1 transition-colors hover:text-foreground"
          }
        >
          {value === "en" ? t("languages.en") : t("languages.ja")}
        </button>
      ))}
    </fieldset>
  );
}
