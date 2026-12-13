import { notFound, redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type * as React from "react";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { findUserById } from "@/lib/auth/user";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

/** The shell does request-specific work (session, workspace) on every navigation. */
export const instant = false;

/**
 * One shell for the whole workspace: the rail, sidebar and top bar are rendered here
 * and survive navigation, so only the page behind them changes.
 */
export default async function WorkspaceLayout({ params, children }: { params: Promise<{ ws: string }>; children: React.ReactNode }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const [workspace, user, te] = await Promise.all([
    workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound()),
    findUserById(ctx.userId),
    getTranslations("enums"),
  ]);

  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <WorkspaceShell
        key={workspace.id}
        workspace={{
          slug: workspace.slug,
          name: workspace.name,
          initials: workspace.name.slice(0, 2).toUpperCase(),
          role: workspace.role,
        }}
        user={{ id: ctx.userId, name: user?.name ?? te("workspaceRole.member") }}
      >
        {children}
      </WorkspaceShell>
    </NextIntlClientProvider>
  );
}
