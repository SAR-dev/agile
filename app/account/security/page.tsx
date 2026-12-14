import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { oidcConfig } from "@/lib/auth/oidc";
import { getSession, getVerifiedSession, listSessions } from "@/lib/auth/session";
import { findUserById, getUserTimeZone } from "@/lib/auth/user";
import { formatDateTime } from "@/lib/format/date";
import { parseUserAgent } from "@/lib/user-agent";
import { SecurityClient } from "./security-client";

export const instant = false;

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const pending = await getSession();
  if (pending?.mfaPending) redirect("/login/2fa");
  const session = await getVerifiedSession();
  const { error } = await searchParams;
  const [t, nav, auth, locale] = await Promise.all([
    getTranslations("account"),
    getTranslations("nav"),
    getTranslations("auth"),
    getLocale(),
  ]);

  if (!session) {
    return (
      <>
        <ShellBreadcrumb items={[nav("account"), nav("security")]} />
        <div className="flex flex-col gap-5 p-5">
          <PageHeader title={nav("security")} meta={t("securityMeta")} />
          <p className="text-sm text-muted-foreground">{t("signInToManage")}</p>
          <Button asChild className="w-fit">
            <Link href="/login">{auth("signIn")}</Link>
          </Button>
        </div>
      </>
    );
  }

  const [dbSessions, user] = await Promise.all([listSessions(session.userId), findUserById(session.userId)]);
  const oidc = oidcConfig();
  let oidcProviderHost: string | null = null;
  if (oidc) {
    try {
      oidcProviderHost = new URL(oidc.issuer).hostname;
    } catch {
      oidcProviderHost = null;
    }
  }

  const timeZone = await getUserTimeZone(session.userId);
  const deviceLabel = (userAgent: string | null | undefined) => {
    const { browser, os } = parseUserAgent(userAgent);
    if (browser && os) return t("deviceLabel", { browser, os });
    return browser ?? os ?? t("deviceUnknown");
  };

  // This device first, then the most recently active sessions.
  const rows = [...dbSessions]
    .sort((a, b) => {
      if (a.id === session.id) return -1;
      if (b.id === session.id) return 1;
      return (b.lastSeenAt ?? b.createdAt).getTime() - (a.lastSeenAt ?? a.createdAt).getTime();
    })
    .map((row) => ({
      id: row.id,
      device: deviceLabel(row.userAgent),
      kind: /iphone|android|mobile/i.test(row.userAgent ?? "") ? ("mobile" as const) : ("desktop" as const),
      ip: row.ip ?? "—",
      lastActive: formatDateTime((row.lastSeenAt ?? row.createdAt).toISOString(), locale, timeZone),
      signedIn: formatDateTime(row.createdAt.toISOString(), locale, timeZone),
      current: row.id === session.id,
    }));

  return (
    <>
      <ShellBreadcrumb items={[nav("account"), nav("security")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title={nav("security")} meta={t("securityMeta")} />
        {error === "oidc_failed" ? (
          <p role="alert" className="text-sm text-destructive">
            {auth("oidcFailed")}
          </p>
        ) : null}
        <SecurityClient
          sessions={rows}
          currentSessionId={session.id}
          totpEnabled={user?.totpEnabled ?? false}
          oidcConfigured={oidc !== null}
          oidcLinked={Boolean(user?.oidcSubject)}
          oidcProviderHost={oidcProviderHost}
        />
      </div>
    </>
  );
}
