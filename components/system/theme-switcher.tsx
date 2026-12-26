"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateThemeAction } from "@/app/actions/preferences";
import { setThemeCookieAction } from "@/app/actions/theme";
import { isTheme, THEME_CHOICES, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS = {
  light: { icon: Sun, label: "themeLight" },
  dark: { icon: Moon, label: "themeDark" },
  system: { icon: Monitor, label: "themeSystem" },
} as const;

/** Icon toggle for the theme on public pages; signed-in users' stored preference wins. */
export function ThemeSwitcher({ signedIn = false }: { signedIn?: boolean }) {
  const t = useTranslations("common");
  const router = useRouter();
  // Unknown until mounted, so the thumb never slides in from the wrong place.
  const [theme, setTheme] = React.useState<Theme | null>(null);

  React.useEffect(() => {
    const attr = document.documentElement.dataset.theme;
    setTheme(isTheme(attr) ? attr : "light");
  }, []);

  const choose = async (next: Theme) => {
    if (next === theme) return;
    setTheme(next);
    // Apply immediately, before the server round-trip, so there is no flash.
    document.documentElement.dataset.theme = next;
    const result = signedIn ? await updateThemeAction({ theme: next }) : await setThemeCookieAction({ theme: next });
    if (!result.ok) toast.error(result.error.message);
    router.refresh();
  };

  return (
    <fieldset className="relative m-0 grid h-7 min-w-0 shrink-0 grid-cols-3 rounded-full border border-border-strong bg-muted p-0.5">
      <legend className="sr-only">{t("theme")}</legend>
      {theme ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)] rounded-full bg-primary transition-transform duration-200 ease-out",
            theme === "dark" && "translate-x-full",
            theme === "system" && "translate-x-[200%]",
          )}
        />
      ) : null}
      {THEME_CHOICES.map((choice) => {
        const { icon: Icon, label } = OPTIONS[choice];
        return (
          <button
            key={choice}
            type="button"
            onClick={() => void choose(choice)}
            aria-label={t(label)}
            title={t(label)}
            aria-pressed={theme === choice}
            className={cn(
              "relative flex w-7 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40",
              theme === choice ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-3.5" />
          </button>
        );
      })}
    </fieldset>
  );
}
