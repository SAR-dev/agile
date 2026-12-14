import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type * as React from "react";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { findUserById } from "@/lib/auth/user";
import { requireAdminPage } from "./_guard";

/** Admin pages are request-specific and render inside the same shell as the rest of the app. */
export const instant = false;

/**
 * Gives every `/admin` page the rail, sidebar and top bar. Each page still calls
 * `requireAdminPage()` itself: a layout does not re-run on client navigation, so it is
 * not enough to protect the pages.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdminPage();
  const [user, nav] = await Promise.all([findUserById(ctx.userId), getTranslations("nav")]);

  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <WorkspaceShell
        workspace={{ slug: "", name: nav("systemAdmin"), initials: "SA" }}
        user={{ id: ctx.userId, name: user?.name ?? nav("systemAdmin") }}
        signedIn
      >
        {children}
      </WorkspaceShell>
    </NextIntlClientProvider>
  );
}
