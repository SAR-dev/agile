import { Inbox, Info, ListChecks, Plus, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { IssueCard } from "@/components/issues/issue-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Pagination } from "@/components/ui/pagination";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SetupChecklist } from "@/components/ui/setup-checklist";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatTile } from "@/components/ui/stat-tile";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PagedExample } from "./paged-example";
import { Section } from "./section";

/**
 * Static variant galleries for the foundation components: every variant, size and state is rendered side
 * by side with its prop value as the caption. Nothing here is a control; the page is public, demo data only.
 * Captions are prop names and values (code), so they are not translated.
 */

const PRIORITIES: Priority[] = ["highest", "high", "medium", "low", "lowest"];
const ISSUE_TYPES: IssueType[] = ["story", "bug", "task", "epic", "subtask"];

/**
 * Components listed in the jump index at the top of the page, in page order. A `Row` whose label is one of
 * these gets the anchor `#variant-<name>`; Button and IssueCard span several rows, so their wrappers set it.
 */
export const VARIANT_INDEX = [
  "Button",
  "Input",
  "Textarea",
  "DateTimePicker",
  "Select",
  "Checkbox",
  "Switch",
  "ToggleGroup",
  "Lozenge",
  "StatusLozenge",
  "PriorityIcon",
  "TypeDot",
  "IssueKey",
  "UserAvatar",
  "Alert",
  "Progress",
  "Spinner",
  "Skeleton",
  "EmptyState",
  "StatTile",
  "Stepper",
  "Pagination",
  "SetupChecklist",
  "IssueCard",
] as const;

const INDEXED = new Set<string>(VARIANT_INDEX);
const anchorId = (name: string) => `variant-${name}`;
/** Clears the sticky mobile jump bar; on `lg` the side nav is beside the content, so a small gap is enough. */
const ANCHOR_OFFSET = "scroll-mt-16 lg:scroll-mt-6";

/** Chip links to every component below, so a long section (Fields, Composites) can be skipped into directly. */
export function VariantIndex() {
  const tv = useTranslations("showcase.variants");
  return (
    <nav aria-label={tv("indexLabel")} className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{tv("indexTitle")}</span>
      {VARIANT_INDEX.map((name) => (
        <a
          key={name}
          href={`#${anchorId(name)}`}
          translate="no"
          className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          {name}
        </a>
      ))}
    </nav>
  );
}

/** One labelled row of variants: a mono caption, then the examples wrapped in a flex row. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const indexed = INDEXED.has(label);
  return (
    <div
      id={indexed ? anchorId(label) : undefined}
      className={`grid gap-2 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-start ${indexed ? ANCHOR_OFFSET : ""}`}
    >
      <span translate="no" className="font-mono text-xs text-muted-foreground sm:pt-2">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-3">{children}</div>
    </div>
  );
}

/** One example with its caption underneath (e.g. `invalid`, `disabled`). */
function Cell({ caption, children, className }: { caption: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={`m-0 grid min-w-0 gap-1.5 ${className ?? ""}`}>
      <div className="flex min-h-8 min-w-0 items-center">{children}</div>
      <figcaption translate="no" className="font-mono text-[11px] text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}

const noop = () => undefined;

// ---------------------------------------------------------------------------------------------
// Buttons

const BUTTON_VARIANTS = ["default", "secondary", "subtle", "ghost", "destructive", "link"] as const;

export function ButtonVariants() {
  const t = useTranslations("showcase");
  const tv = useTranslations("showcase.variants");
  return (
    <Section title={t("buttons")} group="foundations">
      <div id={anchorId("Button")} className={`grid gap-4 ${ANCHOR_OFFSET}`}>
        {BUTTON_VARIANTS.map((variant) => (
          <Row key={variant} label={variant}>
            <Cell caption="default">
              <Button variant={variant}>{tv("buttonSample")}</Button>
            </Cell>
            <Cell caption="sm">
              <Button variant={variant} size="sm">
                {tv("buttonSample")}
              </Button>
            </Cell>
            <Cell caption="icon">
              <Button variant={variant} size="icon" aria-label={t("add")}>
                <Plus />
              </Button>
            </Cell>
            <Cell caption="icon-sm">
              <Button variant={variant} size="icon-sm" aria-label={t("add")}>
                <Plus />
              </Button>
            </Cell>
            <Cell caption="disabled">
              <Button variant={variant} disabled>
                {tv("buttonSample")}
              </Button>
            </Cell>
          </Row>
        ))}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Fields

export function FieldVariants() {
  const t = useTranslations("showcase");
  const tv = useTranslations("showcase.variants");
  const te = useTranslations("enums");
  const statusItems = (
    <SelectContent>
      <SelectItem value="todo">{te("issueStatus.todo")}</SelectItem>
      <SelectItem value="in_progress">{te("issueStatus.in_progress")}</SelectItem>
      <SelectItem value="done">{te("issueStatus.done")}</SelectItem>
    </SelectContent>
  );
  return (
    <Section title={t("fields")} group="foundations">
      <div className="grid gap-4">
        <Row label="Input">
          <Cell caption="default" className="w-52">
            <Input aria-label={tv("inputLabel")} placeholder={tv("inputPlaceholder")} />
          </Cell>
          <Cell caption="filled" className="w-52">
            <Input aria-label={tv("inputLabel")} defaultValue="Ana Novak" />
          </Cell>
          <Cell caption="aria-invalid" className="w-52">
            <Input aria-label={tv("inputLabel")} aria-invalid defaultValue="ana@" />
          </Cell>
          <Cell caption="disabled" className="w-52">
            <Input aria-label={tv("inputLabel")} placeholder={tv("inputPlaceholder")} disabled />
          </Cell>
        </Row>
        <Row label="Textarea">
          <Cell caption="default" className="w-52">
            <Textarea aria-label={tv("textareaLabel")} placeholder={tv("textareaPlaceholder")} />
          </Cell>
          <Cell caption="aria-invalid" className="w-52">
            <Textarea aria-label={tv("textareaLabel")} aria-invalid defaultValue={tv("textareaValue")} />
          </Cell>
          <Cell caption="disabled" className="w-52">
            <Textarea aria-label={tv("textareaLabel")} placeholder={tv("textareaPlaceholder")} disabled />
          </Cell>
        </Row>
        <Row label="DateTimePicker">
          <Cell caption="default" className="w-64">
            <DateTimePicker value={{ date: undefined, time: "" }} />
          </Cell>
          <Cell caption="invalid" className="w-64">
            <DateTimePicker value={{ date: undefined, time: "25:00" }} dateInvalid timeInvalid />
          </Cell>
          <Cell caption="disabled" className="w-64">
            <DateTimePicker value={{ date: undefined, time: "" }} disabled />
          </Cell>
        </Row>
        <Row label="Select">
          <Cell caption="placeholder" className="w-52">
            <Select>
              <SelectTrigger aria-label={t("status")} className="w-full">
                <SelectValue placeholder={tv("selectPlaceholder")} />
              </SelectTrigger>
              {statusItems}
            </Select>
          </Cell>
          <Cell caption="value" className="w-52">
            <Select defaultValue="in_progress">
              <SelectTrigger aria-label={t("status")} className="w-full">
                <SelectValue />
              </SelectTrigger>
              {statusItems}
            </Select>
          </Cell>
          <Cell caption="aria-invalid" className="w-52">
            <Select>
              <SelectTrigger aria-label={t("status")} aria-invalid className="w-full">
                <SelectValue placeholder={tv("selectPlaceholder")} />
              </SelectTrigger>
              {statusItems}
            </Select>
          </Cell>
          <Cell caption="disabled" className="w-52">
            <Select disabled>
              <SelectTrigger aria-label={t("status")} className="w-full">
                <SelectValue placeholder={tv("selectPlaceholder")} />
              </SelectTrigger>
              {statusItems}
            </Select>
          </Cell>
        </Row>
        <Row label="Checkbox">
          {(
            [
              ["unchecked", {}],
              ["checked", { defaultChecked: true }],
              ["disabled", { disabled: true }],
              ["disabled + checked", { disabled: true, defaultChecked: true }],
            ] as const
          ).map(([caption, props]) => (
            <Cell key={caption} caption={caption}>
              <span className="flex items-center gap-2 text-sm">
                <Checkbox id={`variant-checkbox-${caption}`} {...props} />
                <Label htmlFor={`variant-checkbox-${caption}`}>{tv("toggleSample")}</Label>
              </span>
            </Cell>
          ))}
        </Row>
        <Row label="Switch">
          {(
            [
              ["off", {}],
              ["on", { defaultChecked: true }],
              ["disabled", { disabled: true }],
              ["disabled + on", { disabled: true, defaultChecked: true }],
            ] as const
          ).map(([caption, props]) => (
            <Cell key={caption} caption={caption}>
              <span className="flex items-center gap-2 text-sm">
                <Switch id={`variant-switch-${caption}`} {...props} />
                <Label htmlFor={`variant-switch-${caption}`}>{tv("toggleSample")}</Label>
              </span>
            </Cell>
          ))}
        </Row>
        <Row label="ToggleGroup">
          {(["list", "board"] as const).map((selected) => (
            <Cell key={selected} caption={`value="${selected}"`}>
              <ToggleGroup type="single" value={selected} aria-label={tv("viewLabel")}>
                <ToggleGroupItem value="list">{tv("viewList")}</ToggleGroupItem>
                <ToggleGroupItem value="board">{tv("viewBoard")}</ToggleGroupItem>
              </ToggleGroup>
            </Cell>
          ))}
        </Row>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Status, priority, type, avatar

export function StatusVariants() {
  const t = useTranslations("showcase");
  const tv = useTranslations("showcase.variants");
  const te = useTranslations("enums");
  return (
    <Section title={t("lozenges")} nav={t("lozengesNav")} group="foundations">
      <div className="grid gap-4">
        <Row label="Lozenge">
          {(["neutral", "todo", "progress", "done", "danger"] as const).map((tone) => (
            <Cell key={tone} caption={tone}>
              <Lozenge tone={tone}>{tv("lozengeSample")}</Lozenge>
            </Cell>
          ))}
        </Row>
        <Row label="StatusLozenge">
          {(["todo", "doing", "done"] as const).map((category) => (
            <Cell key={category} caption={category}>
              <StatusLozenge category={category} />
            </Cell>
          ))}
        </Row>
        <Row label="PriorityIcon">
          {PRIORITIES.map((priority) => (
            <Cell key={priority} caption={priority}>
              <span className="flex items-center gap-1 text-xs">
                <PriorityIcon priority={priority} />
                {te(`priority.${priority}`)}
              </span>
            </Cell>
          ))}
        </Row>
        <Row label="TypeDot">
          {ISSUE_TYPES.map((type) => (
            <Cell key={type} caption={type}>
              <TypeDot type={type} />
            </Cell>
          ))}
        </Row>
        <Row label="IssueKey">
          <Cell caption="projectKey + number">
            <IssueKey projectKey="ENG" number={42} />
          </Cell>
        </Row>
        <Row label="UserAvatar">
          <Cell caption="default">
            <UserAvatar name="Ana Novak" />
          </Cell>
          <Cell caption="size-8">
            <UserAvatar name="Rafi Sayed" className="size-8" />
          </Cell>
          <Cell caption="size-12">
            <UserAvatar name="Kenji Tanaka" className="size-12" />
          </Cell>
        </Row>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Issue card

export function IssueCardVariants() {
  const t = useTranslations("showcase");
  const tv = useTranslations("showcase.variants");
  const base = { projectKey: "ENG", number: 38, title: tv("issueCardShort"), type: "story", priority: "medium" as Priority };
  const ana = { id: "u2", name: "Ana Novak" };
  const cards: { caption: string; card: React.ReactNode }[] = [
    { caption: "default", card: <IssueCard {...base} points={5} epic={tv("issueCardEpic")} assignee={ana} /> },
    { caption: "minimal", card: <IssueCard {...base} /> },
    {
      caption: "long title",
      card: <IssueCard {...base} title={tv("issueCardLong")} points={8} epic={tv("issueCardEpic")} assignee={ana} />,
    },
    { caption: "blocked", card: <IssueCard {...base} blocked points={3} assignee={ana} /> },
    { caption: "selected", card: <IssueCard {...base} selected points={3} assignee={ana} /> },
    {
      caption: "checklist + due",
      card: <IssueCard {...base} points={2} assignee={ana} checklist={{ done: 2, total: 5 }} dueLabel={tv("issueCardDue")} />,
    },
    ...ISSUE_TYPES.map((type) => ({
      caption: `type: ${type}`,
      card: <IssueCard {...base} type={type} priority={PRIORITIES[ISSUE_TYPES.indexOf(type)]} points={1} assignee={ana} />,
    })),
  ];
  return (
    <Section title={t("issueCard")} group="issues">
      <div id={anchorId("IssueCard")} className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${ANCHOR_OFFSET}`}>
        {cards.map(({ caption, card }) => (
          <Cell key={caption} caption={caption} className="max-w-xs">
            {/* min-w-0: the card's intrinsic width is wider than a 3-column cell at 1440px. */}
            <div className="w-full min-w-0">{card}</div>
          </Cell>
        ))}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Feedback and loading

export function FeedbackVariants() {
  const t = useTranslations("showcase");
  const tv = useTranslations("showcase.variants");
  return (
    <Section title={t("emptyAndLoading")} group="foundations">
      <div className="grid gap-4">
        <Row label="Alert">
          {(["default", "info", "warning", "destructive"] as const).map((variant) => (
            <Cell key={variant} caption={variant} className="w-full max-w-md">
              <Alert variant={variant} className="w-full">
                {variant === "warning" || variant === "destructive" ? <TriangleAlert aria-hidden /> : <Info aria-hidden />}
                <div className="grid gap-0.5">
                  <AlertTitle>{tv("alertTitle")}</AlertTitle>
                  <AlertDescription>{tv("alertBody")}</AlertDescription>
                </div>
              </Alert>
            </Cell>
          ))}
        </Row>
        <Row label="Progress">
          {[0, 40, 100].map((value) => (
            <Cell key={value} caption={`value=${value}`} className="w-40">
              <Progress value={value} aria-label={tv("progressLabel")} />
            </Cell>
          ))}
        </Row>
        <Row label="Spinner">
          <Cell caption="default">
            <Spinner />
          </Cell>
          <Cell caption="size-6">
            <Spinner className="size-6" />
          </Cell>
          <Cell caption="size-8">
            <Spinner className="size-8" />
          </Cell>
        </Row>
        <Row label="Skeleton">
          <Cell caption="line">
            <Skeleton className="h-3 w-48 max-w-full" />
          </Cell>
          <Cell caption="circle">
            <Skeleton className="size-10 rounded-full" />
          </Cell>
          <Cell caption="block">
            <Skeleton className="h-20 w-48 max-w-full" />
          </Cell>
        </Row>
        <Row label="EmptyState">
          <Cell caption="icon + action" className="w-full max-w-sm">
            <EmptyState
              title={tv("emptyStateSample")}
              icon={<Inbox />}
              action={<Button variant="secondary">{tv("emptyStateAction")}</Button>}
              className="w-full py-8"
            />
          </Cell>
          <Cell caption="title only" className="w-full max-w-sm">
            <EmptyState title={tv("emptyStateSample")} className="w-full py-8" />
          </Cell>
        </Row>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Stats, steps and paging

export function CompositeVariants() {
  const tv = useTranslations("showcase.variants");
  const stepperSteps = [
    { id: "account", label: tv("stepperStep1") },
    { id: "workspace", label: tv("stepperStep2") },
    { id: "project", label: tv("stepperStep3") },
  ];
  const setupSteps = [
    { id: "project", label: tv("setupStep1") },
    { id: "invite", label: tv("setupStep2") },
    { id: "sprint", label: tv("setupStep3") },
    { id: "repo", label: tv("setupStep4") },
  ];
  const setupWith = (done: number) => setupSteps.map((step, index) => ({ ...step, done: index < done }));
  return (
    <Section title={tv("compositeTitle")} nav={tv("compositeNav")} group="foundations">
      <div className="grid gap-4">
        <Row label="StatTile">
          <Cell caption="icon + hint" className="w-56">
            <StatTile label={tv("statTileLabel")} value="42" hint={tv("statTileHint")} icon={<ListChecks />} className="w-full" />
          </Cell>
          <Cell caption="icon" className="w-56">
            <StatTile label={tv("statTileLabel")} value="42" icon={<ListChecks />} className="w-full" />
          </Cell>
          <Cell caption="label + value" className="w-56">
            <StatTile label={tv("statTileLabel")} value="42" className="w-full" />
          </Cell>
        </Row>
        <Row label="Stepper">
          {[0, 1, 2, 3].map((current) => (
            <Cell key={current} caption={current === 3 ? "current=3 (all done)" : `current=${current}`} className="w-full max-w-lg">
              <Stepper className="w-full" current={current} steps={stepperSteps} />
            </Cell>
          ))}
        </Row>
        <Row label="Pagination">
          <Cell caption="first page" className="w-full max-w-md">
            <PagedExample page={0} />
          </Cell>
          <Cell caption="middle page" className="w-full max-w-md">
            <PagedExample page={2} />
          </Cell>
          <Cell caption="last page" className="w-full max-w-md">
            <PagedExample page={4} />
          </Cell>
        </Row>
        <Row label="SetupChecklist">
          <Cell caption="no steps done" className="w-full max-w-sm">
            <SetupChecklist className="w-full" steps={setupWith(0)} onStep={noop} />
          </Cell>
          <Cell caption="partly done" className="w-full max-w-sm">
            <SetupChecklist className="w-full" steps={setupWith(2)} onStep={noop} />
          </Cell>
          <Cell caption="all done" className="w-full max-w-sm">
            <SetupChecklist className="w-full" steps={setupWith(4)} onStep={noop} />
          </Cell>
          <Cell caption="disabled" className="w-full max-w-sm">
            <SetupChecklist className="w-full" steps={setupWith(1)} onStep={noop} disabled />
          </Cell>
          <Cell caption="no steps" className="w-full max-w-sm">
            <SetupChecklist className="w-full" steps={[]} />
          </Cell>
        </Row>
      </div>
    </Section>
  );
}
