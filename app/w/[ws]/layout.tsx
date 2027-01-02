import { notFound, redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import * as React from "react";
import { DayPlanNoticeHost } from "@/components/day-plan/day-plan-notice-host";
import { ProjectChatStoreProvider } from "@/components/projects/project-chat-store";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import { StatusColorsProvider } from "@/components/ui/status-colors";
import { APP_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { canUseAiChat } from "@/lib/ai/availability";
import { findUserById, getUserTimeZone } from "@/lib/auth/user";
import { rememberWorkspace } from "@/lib/navigation/last-visited";
import { getCtx } from "@/lib/permissions/ctx";
import { avatarSrc } from "@/lib/profile/avatar";
import { listSpaceProjects } from "@/lib/projects/docs";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";

/** The shell does request-specific work (session, workspace) on every navigation. */
export const instant = false;

/**
 * One shell for the whole workspace: the rail, sidebar and top bar are rendered here
 * and survive navigation, so only the page behind them changes. The session and workspace
 * lookups suspend, so the shell skeleton stands in until they resolve; without it a first
 * load would show the parent `loading.tsx`, which has no rail, sidebar or top bar.
 */
export default function WorkspaceLayout({ params, children }: { params: Promise<{ ws: string }>; children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<ShellSkeleton />}>
      <WorkspaceShellLoader params={params}>{children}</WorkspaceShellLoader>
    </React.Suspense>
  );
}

async function WorkspaceShellLoader({ params, children }: { params: Promise<{ ws: string }>; children: React.ReactNode }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const [workspace, user, te, timeZone] = await Promise.all([
    workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound()),
    findUserById(ctx.userId),
    getTranslations("enums"),
    getUserTimeZone(ctx.userId),
  ]);
  // Resolved here so a linked wiki space renders its project sidebar on the first paint.
  const [aiChat, spaceProjects, statuses] = await Promise.all([
    canUseAiChat(ctx, workspace.id),
    listSpaceProjects(ctx, workspace.id),
    listStatuses(ctx, workspace.id, { includeArchived: true }),
  ]);

  // Remember where the user is for the next sign-in (D3); the upsert is a no-op when unchanged.
  const [locale] = await Promise.all([getLocale(), rememberWorkspace(ctx.userId, workspace.id)]);
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, APP_NAMESPACES)}>
      <StatusColorsProvider statuses={statuses}>
        <ProjectChatStoreProvider key={workspace.id} workspaceSlug={workspace.slug}>
          <WorkspaceShell
            key={workspace.id}
            spaceProjects={spaceProjects}
            timeZone={timeZone}
            workspace={{
              id: workspace.id,
              slug: workspace.slug,
              name: workspace.name,
              initials: workspace.name.slice(0, 2).toUpperCase(),
              iconKey: workspace.iconKey,
              role: workspace.role,
              aiChat,
            }}
            user={{
              id: ctx.userId,
              name: user?.name ?? te("workspaceRole.member"),
              email: user?.email,
              avatarUrl: avatarSrc(ctx.userId, user?.avatarKey),
            }}
          >
            {children}
            <DayPlanNoticeHost />
          </WorkspaceShell>
        </ProjectChatStoreProvider>
      </StatusColorsProvider>
    </NextIntlClientProvider>
  );
}
