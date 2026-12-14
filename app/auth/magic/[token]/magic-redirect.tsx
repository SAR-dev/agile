"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { useEffect } from "react";
import { postJson } from "@/lib/client/api";

/**
 * Exchanges the magic token via an origin-checked POST (never a GET, so
 * link scanners/prefetchers cannot burn the single-use token), then does a
 * full document navigation to the destination.
 */
export function MagicRedirect({ token }: { token: string }) {
  const t = useTranslations("auth");
  const [submitted, setSubmitted] = React.useState(false);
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
        <button
          type="submit"
          disabled={submitted}
          aria-busy={submitted || undefined}
          className="text-primary underline-offset-4 hover:underline disabled:opacity-50"
          onClick={() => setSubmitted(true)}
        >
          {t("continue")}
        </button>
      </form>
    </p>
  );
}
