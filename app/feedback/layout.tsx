import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import * as React from "react";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { findUserById, getUserTimeZone } from "@/lib/auth/user";
import { getCtx } from "@/lib/permissions/ctx";
import { avatarSrc } from "@/lib/profile/avatar";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/**
 * The feedback board belongs to no workspace but keeps the app shell, with the
 * rail pointing at the caller's first workspace (as `/account` does).
 */
export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<ShellSkeleton />}>
      <FeedbackShellLoader>{children}</FeedbackShellLoader>
    </React.Suspense>
  );
}

async function FeedbackShellLoader({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const [locale, nav] = await Promise.all([getLocale(), getTranslations("nav")]);
  const [user, workspaces, timeZone] = await Promise.all([
    findUserById(ctx.userId),
    workspaceService.listForUser(ctx),
    getUserTimeZone(ctx.userId),
  ]);
  const first = workspaces[0];
  const workspace = first
    ? { id: first.id, slug: first.slug, name: first.name, initials: first.name.slice(0, 2).toUpperCase(), iconKey: first.iconKey }
    : { slug: "", name: nav("feedback"), initials: user?.name.slice(0, 2).toUpperCase() ?? "··" };

  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <WorkspaceShell
        workspace={workspace}
        user={{ id: ctx.userId, name: user?.name ?? nav("guest"), email: user?.email, avatarUrl: avatarSrc(ctx.userId, user?.avatarKey) }}
        signedIn
        timeZone={timeZone}
      >
        {children}
      </WorkspaceShell>
    </NextIntlClientProvider>
  );
}
