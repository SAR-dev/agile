"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateThemeAction } from "@/app/actions/preferences";
import { setThemeCookieAction } from "@/app/actions/theme";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { THEME_CHOICES, type Theme } from "@/lib/theme";

/** Theme choice for public pages; signed-in users' stored preference wins. */
export function ThemeSwitcher({ signedIn = false }: { signedIn?: boolean }) {
  const t = useTranslations("common");
  const router = useRouter();
  const [theme, setTheme] = React.useState<Theme>("light");

  React.useEffect(() => {
    const attr = document.documentElement.dataset.theme;
    if (attr === "dark" || attr === "system") setTheme(attr);
  }, []);

  const change = async (value: string) => {
    const next = value as Theme;
    setTheme(next);
    // Apply immediately, before the server round-trip, so there is no flash.
    document.documentElement.dataset.theme = next;
    const result = signedIn ? await updateThemeAction({ theme: next }) : await setThemeCookieAction({ theme: next });
    if (!result.ok) toast.error(result.error.message);
    router.refresh();
  };

  return (
    <Select value={theme} onValueChange={(value) => void change(value)}>
      <SelectTrigger className="w-28" aria-label={t("theme")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {THEME_CHOICES.map((choice) => (
          <SelectItem key={choice} value={choice}>
            {t(`theme${choice[0].toUpperCase()}${choice.slice(1)}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
