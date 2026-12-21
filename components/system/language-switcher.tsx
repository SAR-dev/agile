"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setLocaleCookieAction } from "@/app/actions/locale";
import { locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

/**
 * Language toggle for signed-out pages. It writes only the cookie: the signed-in
 * user's stored setting (set on Account → Profile) always wins over it.
 */
export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Moves the thumb on click, before the server has re-rendered the page.
  const [selected, setSelected] = useOptimistic<string>(locale);

  const choose = (value: string) => {
    if (value === selected) return;
    startTransition(async () => {
      setSelected(value);
      const result = await setLocaleCookieAction({ locale: value });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      document.documentElement.lang = value;
      router.refresh();
    });
  };

  return (
    <fieldset
      className="relative m-0 grid h-7 min-w-0 shrink-0 grid-cols-2 rounded-full border border-border-strong bg-muted p-0.5 text-xs font-medium"
      disabled={pending}
    >
      <legend className="sr-only">{t("language")}</legend>
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full bg-primary transition-transform duration-200 ease-out",
          selected === "ja" && "translate-x-full",
        )}
      />
      {locales.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => choose(value)}
          aria-label={t(`languages.${value}`)}
          aria-pressed={selected === value}
          className={cn(
            "relative min-w-9 rounded-full px-2 sm:min-w-12 sm:px-2.5 whitespace-nowrap transition-colors",
            selected === value ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {value === "en" ? "EN" : t("languages.ja")}
        </button>
      ))}
    </fieldset>
  );
}
