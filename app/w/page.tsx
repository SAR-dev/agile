import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PICKER_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { WorkspaceList } from "./workspace-list";

/** Workspace picker. Workspaces are created by the CLI, so there is no create action. */
export const instant = false;

export default async function WorkspacePickerPage() {
  const ctx = await getCtx();
  const workspaces = ctx ? await workspaceService.listForUser(ctx) : [];
  const stats = ctx
    ? await workspaceService.pickerStats(
        ctx,
        workspaces.map((workspace) => workspace.id),
      )
    : {};
  const admin = Boolean(ctx && isSystemAdmin(ctx));
  const [t, nav, auth] = await Promise.all([getTranslations("workspaces"), getTranslations("nav"), getTranslations("auth")]);

  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, PICKER_NAMESPACES)}>
      <div className="flex min-h-screen flex-col bg-background">
        <SiteNavbar signedIn={Boolean(ctx)} />
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 p-5">
          <PageHeader
            title={nav("yourWorkspaces")}
            meta={admin ? t("pickerMetaAdmin") : t("pickerMetaChoose")}
            actions={
              admin ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href="/admin">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    {t("systemAdminOverview")}
                  </Link>
                </Button>
              ) : null
            }
          />
          {!ctx ? (
            <EmptyState
              title={t("signInToSee")}
              action={
                <Button asChild>
                  <Link href="/login">{auth("signIn")}</Link>
                </Button>
              }
            />
          ) : workspaces.length === 0 ? (
            <EmptyState title={auth("noWorkspaceAccessDescription")} />
          ) : (
            <WorkspaceList
              workspaces={workspaces.map((workspace) => ({
                id: workspace.id,
                slug: workspace.slug,
                name: workspace.name,
                role: workspace.role === "owner" ? "owner" : "member",
                stats: stats[workspace.id] ?? { projects: 0, members: 0, activeSprints: 0 },
              }))}
            />
          )}
        </main>
      </div>
    </NextIntlClientProvider>
  );
}
