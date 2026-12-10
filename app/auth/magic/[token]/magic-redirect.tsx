"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

/**
 * A full document navigation, not a router push: the RSC prefetch of the
 * redirect target would consume the single-use magic token before the real
 * navigation. The link is also rendered for browsers without JavaScript.
 */
export function MagicRedirect({ token }: { token: string }) {
  const t = useTranslations("auth");
  const href = `/api/auth/magic?token=${encodeURIComponent(token)}`;
  useEffect(() => {
    window.location.replace(href);
  }, [href]);

  return (
    <p className="text-sm text-muted-foreground">
      {t("signingYouIn")}{" "}
      <a className="text-primary underline-offset-4 hover:underline" href={href}>
        {t("continue")}
      </a>
    </p>
  );
}
