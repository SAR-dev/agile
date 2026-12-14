"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { postJson } from "@/lib/client/api";

/**
 * Exchanges the magic token via an origin-checked POST (never a GET, so
 * link scanners/prefetchers cannot burn the single-use token), then does a
 * full document navigation to the destination.
 */
export function MagicRedirect({ token }: { token: string }) {
  const t = useTranslations("auth");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await postJson<{ mfaPending: boolean; homePath?: string }>("/api/auth/magic", { token });
      if (cancelled) return;
      window.location.replace(result.ok ? (result.data.mfaPending ? "/login/2fa" : (result.data.homePath ?? "/w")) : "/auth/magic/expired");
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <p className="text-sm text-muted-foreground">
      {t("signingYouIn")}{" "}
      <form method="POST" action="/api/auth/magic" className="inline">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="text-primary underline-offset-4 hover:underline">
          {t("continue")}
        </button>
      </form>
    </p>
  );
}
