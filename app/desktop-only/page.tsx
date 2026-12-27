import { Monitor } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CopyButton } from "@/components/ui/copy-button";
import { env } from "@/lib/env";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/** The single notice shown when the central mobile policy blocks a desktop-only route. */
export default async function DesktopOnlyPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const [{ from }, t, ctx] = await Promise.all([searchParams, getTranslations("desktopOnly"), getCtx()]);
  const workspaces = ctx ? await workspaceService.listForUser(ctx) : [];
  const base = workspaces[0] ? `/w/${workspaces[0].slug}` : "/w";
  const link = from?.startsWith("/") && !from.startsWith("//") ? `${env.APP_URL}${from}` : env.APP_URL;
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-5 p-5 text-center">
      <div className="flex size-12 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
        <Monitor aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("body")}</p>
      </div>
      <CopyButton value={link} label={t("copyLink")} />
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
        <Link href={base} className="underline underline-offset-4 hover:text-foreground">
          {t("home")}
        </Link>
        <Link href={`${base}/todos`} className="underline underline-offset-4 hover:text-foreground">
          {t("todos")}
        </Link>
        <Link href={`${base}/wiki`} className="underline underline-offset-4 hover:text-foreground">
          {t("wiki")}
        </Link>
      </div>
    </main>
  );
}
