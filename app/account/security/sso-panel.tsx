"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { unlinkOidcAction } from "@/app/actions/preferences";
import { Button } from "@/components/ui/button";

/** SSO link state for the instance's single OIDC provider (hidden when SSO is off). */
function SsoPanel({ configured, linked, providerHost }: { configured: boolean; linked: boolean; providerHost: string | null }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  if (!configured) return null;

  const disconnect = async () => {
    setBusy(true);
    const result = await unlinkOidcAction();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("ssoDisconnected"));
    router.refresh();
  };

  return (
    <section aria-labelledby="sso-heading" className="flex flex-col gap-2">
      <h2 id="sso-heading" className="text-base font-semibold">
        {t("ssoTitle")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("ssoDescription", { host: providerHost ?? "" })}</p>
      <div className="flex items-center gap-2">
        {linked ? (
          <>
            <span className="text-sm">{t("ssoLinked")}</span>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void disconnect()}>
              {t("ssoDisconnect")}
            </Button>
          </>
        ) : (
          <Button asChild size="sm">
            <a href="/api/auth/oidc/login?link=1">{t("ssoConnect")}</a>
          </Button>
        )}
      </div>
    </section>
  );
}

export { SsoPanel };
