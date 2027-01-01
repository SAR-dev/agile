import { Lock } from "lucide-react";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { FeedbackList } from "@/components/feedback/feedback-list";
import { FeedbackToolbar } from "@/components/feedback/feedback-toolbar";
import { NewPost } from "@/components/feedback/new-post";
import { PageBody } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getPhotoLimits } from "@/lib/feedback/photos";
import { listPosts } from "@/lib/feedback/posts";
import { parseListQuery } from "@/lib/feedback/query";
import { getCtx } from "@/lib/permissions/ctx";
import { listPreferences } from "@/lib/preferences/service";

export const instant = false;

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const query = parseListQuery(await searchParams);
  const [t, locale, list, limits, { timezone }] = await Promise.all([
    getTranslations("feedback"),
    getLocale(),
    listPosts(ctx, query),
    getPhotoLimits(),
    listPreferences(ctx),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[t("title")]} />
      <NewPost title={t("title")} meta={t("meta")} limits={limits} />
      <PageBody>
        <FeedbackToolbar query={query} />
        <FeedbackList items={list.items} hasMore={list.hasMore} query={query} locale={locale} timeZone={timezone} />
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          {t("privacyNotice")}
        </p>
      </PageBody>
    </>
  );
}
