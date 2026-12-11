import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";

type PreviewCard = {
  number: number;
  title: string;
  type: IssueType;
  priority: Priority;
  points: number;
  assignee: string;
  blocked?: boolean;
};

const PREVIEW_COLUMNS: { status: "todo" | "in_progress" | "done" | "in_review"; bar: string; cards: PreviewCard[] }[] = [
  {
    status: "todo",
    bar: "border-status-todo-bar",
    cards: [
      { number: 12, title: "Review invite email wording", type: "task", priority: "medium", points: 2, assignee: "Aiko Tanaka" },
      { number: 15, title: "Export the sprint report", type: "story", priority: "low", points: 3, assignee: "Sam Lee" },
    ],
  },
  {
    status: "in_progress",
    bar: "border-status-progress-bar",
    cards: [
      { number: 8, title: "Drag and drop on the backlog", type: "story", priority: "high", points: 5, assignee: "Priya Nair" },
      {
        number: 9,
        title: "Retry failed attachment uploads",
        type: "bug",
        priority: "highest",
        points: 2,
        assignee: "Aiko Tanaka",
        blocked: true,
      },
    ],
  },
  {
    status: "in_review",
    bar: "border-status-progress-bar",
    cards: [
      { number: 11, title: "Six-box code input with paste support", type: "story", priority: "medium", points: 3, assignee: "Priya Nair" },
    ],
  },
  {
    status: "done",
    bar: "border-status-done-bar",
    cards: [{ number: 4, title: "Connect the SMTP server", type: "task", priority: "medium", points: 1, assignee: "Sam Lee" }],
  },
];

export function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    // Decorative product sketch: the surrounding copy carries the meaning, so hide it from assistive tech.
    <div aria-hidden="true" className="rounded-xl border border-border bg-muted p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">{t("preview.sprintName", { number: 4 })}</span>
        <span className="text-xs text-muted-foreground">{t("preview.sprintMeta")}</span>
        <Lozenge tone="progress" className="ml-auto">
          {te("sprintState.active")}
        </Lozenge>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PREVIEW_COLUMNS.map((col) => (
          <div key={col.status} className={`flex flex-col gap-2.5 border-t-[3px] pt-2 ${col.bar}`}>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold">{te(`issueStatus.${col.status}`)}</span>
              <span className="text-muted-foreground">{col.cards.length}</span>
            </div>
            {col.cards.map((card) => (
              <div key={card.number} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                <p className="line-clamp-2 text-sm font-medium">{card.title}</p>
                <div className="flex items-center gap-2">
                  <TypeDot type={card.type} />
                  <IssueKey projectKey="DEMO" number={card.number} />
                  {card.blocked ? <Lozenge tone="danger">{t("preview.blocked")}</Lozenge> : null}
                  <span className="ml-auto flex items-center gap-2">
                    <PriorityIcon priority={card.priority} />
                    <Lozenge>{card.points}</Lozenge>
                    <UserAvatar name={card.assignee} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlanPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.releases")}</p>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseLaunch")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseLaunchDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[8%] h-3 w-[58%] rounded-full bg-status-progress-bar" />
            </div>
            <Lozenge tone="progress">{te("releaseState.active")}</Lozenge>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseNext")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseNextDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[38%] h-3 w-[46%] rounded-full bg-rail" />
            </div>
            <Lozenge>{te("releaseState.planned")}</Lozenge>
          </div>
        </div>
        <p className="mt-4 text-sm font-semibold">{t("plan.epicProgress")}</p>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-sm">{t("plan.epicName")}</span>
          <div className="h-1.5 flex-1 rounded-full bg-rail">
            <div className="h-full w-[66%] rounded-full bg-status-done-bar" />
          </div>
          <span className="text-xs text-muted-foreground">{t("plan.childrenDone", { done: 4, total: 6 })}</span>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.velocity")}</p>
        <div className="mt-3 flex h-20 items-end gap-2" aria-hidden="true">
          {[38, 52, 44, 66, 58].map((height) => (
            <div key={height} className="w-full rounded-t-sm bg-primary" style={{ height: `${height}%` }} />
          ))}
        </div>
        <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-todo-bar" /> {te("issueStatus.todo")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-progress-bar" /> {te("issueStatus.in_progress")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-done-bar" /> {te("issueStatus.done")}
          </span>
        </div>
        <p className="mt-4 text-sm font-semibold">{t("plan.myOpen")}</p>
        <div className="mt-2 flex flex-col divide-y divide-border">
          {[
            {
              number: 12,
              title: "Review invite email wording",
              type: "task" as IssueType,
              tone: "neutral" as const,
              labelKey: "todo" as const,
            },
            {
              number: 8,
              title: "Drag and drop on the backlog",
              type: "story" as IssueType,
              tone: "progress" as const,
              labelKey: "in_progress" as const,
            },
          ].map((row) => (
            <div key={row.number} className="flex h-9 items-center gap-2 text-sm">
              <TypeDot type={row.type} />
              <IssueKey projectKey="DEMO" number={row.number} />
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              <span className="text-xs text-muted-foreground">{t("plan.points", { done: 16, total: 24 })}</span>
              <Lozenge tone={row.tone}>{te(`issueStatus.${row.labelKey}`)}</Lozenge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PlatformPreview() {
  const t = useTranslations("landing");
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="rounded-xl border border-border bg-card p-4 font-mono text-xs leading-relaxed">
        <p className="break-all">
          <span className="text-primary-strong">$</span> {t("platform.codeRequest")}
        </p>
        <p className="mt-2 break-all text-muted-foreground">{t("platform.codeResponse")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4">
        <Lozenge tone="progress">{t("platform.ruleWhen")}</Lozenge>
        <span className="text-muted-foreground">→</span>
        <Lozenge>{t("platform.ruleCondition")}</Lozenge>
        <span className="text-muted-foreground">→</span>
        <Lozenge tone="done">{t("platform.ruleThen")}</Lozenge>
      </div>
    </div>
  );
}
