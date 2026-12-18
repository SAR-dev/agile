import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { formatDateTime } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { getDashboardData } from "@/lib/reports/dashboard";
import { formatIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string }> };

export const instant = false;

const ACTIVITY_KEYS: Record<string, string> = {
  created: "actCreated",
  status_changed: "actStatusChanged",
  assigned: "actAssigned",
  field_changed: "actFieldChanged",
  sprint_changed: "actSprintChanged",
  label_added: "actLabelAdded",
  label_removed: "actLabelRemoved",
  link_added: "actLinkAdded",
  link_removed: "actLinkRemoved",
  comment_added: "actCommented",
  attachment_added: "actAttachmentAdded",
};

function Widget({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // min-w-0: a grid item's default min-width is its content size, so one
    // long unbroken title would push the card past the viewport on mobile.
    <section className="min-w-0 rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3 min-w-0">{children}</div>
    </section>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="text-sm text-muted-foreground">{text}</p>;
}

/** Workspace dashboard: fixed widgets (my open issues, sprint progress, recent activity, saved views). */
export default async function DashboardPage({ params }: Props) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, locale] = await Promise.all([getTranslations("dashboard"), getTranslations("nav"), getLocale()]);
  const data = await getDashboardData(ctx, workspace.id);
  const base = `/w/${workspace.slug}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("dashboard")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={workspace.name} />
        <div className="grid gap-5 lg:grid-cols-2">
          <Widget title={t("myOpenTitle")}>
            {data.myOpenIssues.length === 0 ? (
              <EmptyLine text={t("myOpenEmpty")} />
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {data.myOpenIssues.map((issue) => (
                  <li key={issue.id}>
                    <Link
                      href={`${base}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                      className="flex h-9 items-center gap-2 rounded-md px-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                    >
                      <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                      <IssueKey projectKey={issue.projectKey} number={issue.number} />
                      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                      <StatusLozenge category={issue.category} label={issue.statusName} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Widget>

          <Widget title={t("sprintsTitle")}>
            {data.sprints.length === 0 ? (
              <EmptyLine text={t("sprintsEmpty")} />
            ) : (
              <ul className="flex flex-col gap-3">
                {data.sprints.map((sprint) => {
                  const percent = sprint.pointsCommitted > 0 ? Math.round((sprint.pointsCompleted / sprint.pointsCommitted) * 100) : 0;
                  return (
                    <li key={sprint.id} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono text-xs text-muted-foreground">{sprint.projectKey}</span>
                        <Link
                          href={`${base}/p/${sprint.projectKey}/board`}
                          className="min-w-0 flex-1 truncate font-medium hover:text-primary hover:underline"
                        >
                          {sprint.name}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {t("pointsProgress", { done: sprint.pointsCompleted, total: sprint.pointsCommitted })}
                          {sprint.daysLeft !== null && sprint.daysLeft >= 0 ? ` · ${t("daysLeft", { count: sprint.daysLeft })}` : ""}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={sprint.name}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                        className="h-1.5 rounded-full bg-rail"
                      >
                        <div className="h-full rounded-full bg-status-done-bar" style={{ width: `${percent}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Widget>

          <Widget title={t("activityTitle")}>
            {data.recentActivity.length === 0 ? (
              <EmptyLine text={t("activityEmpty")} />
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {data.recentActivity.map((activity) => {
                  const key = formatIssueKey(activity.projectKey, activity.number);
                  const verb = t((ACTIVITY_KEYS[activity.type] ?? "actEvent") as "actCreated");
                  return (
                    <li key={activity.id} className="flex items-center gap-2 py-1.5 text-sm">
                      <UserAvatar
                        id={activity.actorId}
                        name={activity.actorName}
                        src={activity.actorAvatarUrl}
                        className="size-5 shrink-0"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{activity.actorName}</span> {verb}{" "}
                        <Link href={`${base}/issues/${key}`} className="font-medium hover:text-primary hover:underline">
                          <IssueKey projectKey={activity.projectKey} number={activity.number} />
                        </Link>{" "}
                        <span className="text-muted-foreground">{activity.title}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(activity.createdAt, locale)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Widget>

          <Widget title={t("savedTitle")}>
            {data.savedViews.length === 0 ? (
              <EmptyLine text={t("savedEmpty")} />
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {data.savedViews.map((view) => {
                  const qs = new URLSearchParams(view.params).toString();
                  return (
                    <li key={view.id}>
                      <Link
                        href={`${base}/p/${view.projectKey}/issues${qs ? `?${qs}` : ""}`}
                        className="flex h-9 items-center gap-2 rounded-md px-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                      >
                        <span className="font-mono text-xs text-muted-foreground">{view.projectKey}</span>
                        <span className="min-w-0 flex-1 truncate">{view.label}</span>
                        {view.shared ? <span className="text-xs text-muted-foreground">({t("savedShared")})</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Widget>
        </div>
      </div>
    </>
  );
}
