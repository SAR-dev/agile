import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import * as React from "react";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { canUseAiChat } from "@/lib/ai/availability";
import { findUserById, getUserTimeZone } from "@/lib/auth/user";
import { getCtx } from "@/lib/permissions/ctx";
import { avatarSrc } from "@/lib/profile/avatar";
import * as workspaceService from "@/lib/workspaces/service";

/** Private notes render in the same shell as account pages, with no workspace sidebar. */
export const instant = false;

export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<ShellSkeleton />}>
      <NotesShellLoader>{children}</NotesShellLoader>
    </React.Suspense>
  );
}

async function NotesShellLoader({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  const [locale, nav] = await Promise.all([getLocale(), getTranslations("nav")]);
  const [user, workspaces] = await Promise.all([
    ctx ? findUserById(ctx.userId) : Promise.resolve(null),
    ctx ? workspaceService.listForUser(ctx) : Promise.resolve([]),
  ]);
  const first = workspaces[0];
  const timeZone = ctx ? await getUserTimeZone(ctx.userId) : undefined;
  const aiChat = ctx && first ? await canUseAiChat(ctx, first.id) : false;
  const workspace = first
    ? { id: first.id, slug: first.slug, name: first.name, initials: first.name.slice(0, 2).toUpperCase(), iconKey: first.iconKey, aiChat }
    : { slug: "", name: nav("account"), initials: user?.name.slice(0, 2).toUpperCase() ?? "··" };

  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <WorkspaceShell
        workspace={workspace}
        user={{
          id: ctx?.userId ?? "guest",
          name: user?.name ?? nav("guest"),
          email: user?.email,
          avatarUrl: avatarSrc(ctx?.userId ?? "guest", user?.avatarKey),
        }}
        signedIn={Boolean(ctx)}
        timeZone={timeZone}
      >
        {children}
      </WorkspaceShell>
    </NextIntlClientProvider>
  );
}
