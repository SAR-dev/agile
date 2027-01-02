import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import * as React from "react";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { findUserById, getUserTimeZone } from "@/lib/auth/user";
import { avatarSrc } from "@/lib/profile/avatar";
import { requireAdminPage } from "./_guard";

/** Admin pages are request-specific and render inside the same shell as the rest of the app. */
export const instant = false;

/**
 * Gives every `/admin` page the rail, sidebar and top bar. Each page still calls
 * `requireAdminPage()` itself: a layout does not re-run on client navigation, so it is
 * not enough to protect the pages.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<ShellSkeleton />}>
      <AdminShellLoader>{children}</AdminShellLoader>
    </React.Suspense>
  );
}

async function AdminShellLoader({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdminPage();
  const [user, nav, timeZone] = await Promise.all([findUserById(ctx.userId), getTranslations("nav"), getUserTimeZone(ctx.userId)]);

  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <WorkspaceShell
        workspace={{ slug: "", name: nav("systemAdmin"), initials: nav("systemAdminInitials") }}
        user={{
          id: ctx.userId,
          name: user?.name ?? nav("systemAdmin"),
          email: user?.email,
          avatarUrl: avatarSrc(ctx.userId, user?.avatarKey),
        }}
        signedIn
        timeZone={timeZone}
      >
        {children}
      </WorkspaceShell>
    </NextIntlClientProvider>
  );
}
