import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { KindBadge, StatusBadge } from "@/components/feedback/badges";
import { LinkifiedText } from "@/components/feedback/linkified-text";
import { PhotoGrid } from "@/components/feedback/photo-grid";
import { DeleteButton, StatusSelect } from "@/components/feedback/post-controls";
import { ReplyForm } from "@/components/feedback/reply-form";
import { VoteButton } from "@/components/feedback/vote-button";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { NotFoundError } from "@/lib/errors";
import { getPhotoLimits } from "@/lib/feedback/photos";
import { getPost } from "@/lib/feedback/posts";
import { formatDateTime } from "@/lib/format/date";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listPreferences } from "@/lib/preferences/service";
import { avatarSrc } from "@/lib/profile/avatar";
import { cn } from "@/lib/utils";

export const instant = false;

export default async function FeedbackPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (!z.uuid().safeParse(id).success) notFound();
  const post = await getPost(ctx, id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const [t, locale, limits, { timezone }] = await Promise.all([
    getTranslations("feedback"),
    getLocale(),
    getPhotoLimits(),
    listPreferences(ctx),
  ]);
  const admin = isSystemAdmin(ctx);
  const byline = (author: string, date: Date) => t("byline", { author, date: formatDateTime(date.toISOString(), locale, timezone) });

  return (
    <>
      <ShellBreadcrumb items={[t("title"), post.title]} />
      <PageHeader
        title={post.title}
        singleRow
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href="/feedback">
              <ArrowLeft className="size-4" />
              {t("back")}
            </Link>
          </Button>
        }
      />
      <PageBody>
        <div className="rounded-lg border border-border bg-card">
          <article className="flex flex-col gap-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KindBadge kind={post.kind} />
                {admin ? null : <StatusBadge status={post.status} />}
              </div>
              {admin ? <StatusSelect postId={post.id} status={post.status} /> : null}
            </div>
            <div className="flex items-start gap-3">
              <VoteButton postId={post.id} title={post.title} votes={post.votes} voted={post.voted} />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="text-xs text-muted-foreground">{byline(post.authorName, post.createdAt)}</p>
                <LinkifiedText text={post.body} />
                <PhotoGrid photos={post.photos} />
              </div>
            </div>
            {admin || post.authorId === ctx.userId ? (
              <div className="flex justify-end">
                <DeleteButton target={{ postId: post.id }} />
              </div>
            ) : null}
          </article>

          <section aria-labelledby="feedback-replies" className="border-t border-border">
            <h2 id="feedback-replies" className="px-4 pt-4 pb-2 text-base font-semibold sm:px-5">
              {t("repliesHeading", { count: post.replyList.length })}
            </h2>
            {post.replyList.length === 0 ? (
              <p className="px-4 pb-4 text-muted-foreground sm:px-5">{t("noReplies")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {post.replyList.map((reply) => (
                  <li key={reply.id} className={cn("flex items-start gap-3 px-4 py-3 sm:px-5", reply.byAdmin && "bg-primary-subtle")}>
                    <UserAvatar
                      id={reply.authorId}
                      name={reply.authorName}
                      src={avatarSrc(reply.authorId, reply.authorAvatarKey)}
                      className="size-7"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {byline(reply.authorName, reply.createdAt)}
                          {reply.byAdmin ? <Lozenge tone="done">{t("adminBadge")}</Lozenge> : null}
                        </span>
                        {admin || reply.authorId === ctx.userId ? <DeleteButton target={{ replyId: reply.id }} /> : null}
                      </div>
                      <LinkifiedText text={reply.body} />
                      <PhotoGrid photos={reply.photos} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ReplyForm postId={post.id} limits={limits} />
        </div>
        <p className="text-xs text-muted-foreground">{t("privacyNotice")}</p>
      </PageBody>
    </>
  );
}
