"use client";

import { Inbox, Info, ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { IssueCard } from "@/components/issues/issue-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SetupChecklist } from "@/components/ui/setup-checklist";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatTile } from "@/components/ui/stat-tile";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import type { ShowcaseGroupId } from "./groups";
import {
  controlVariants,
  defineControls,
  keepOpenForControls,
  Playground,
  type PlaygroundDefinition,
  type PlaygroundProps,
} from "./playground";

/** Translates a `showcase.playground` key. Passed in so the definitions stay pure and the contract test can supply real messages. */
export type PlaygroundTranslate = (key: string) => string;

/** Props of a component's variant axis, e.g. `Variant<typeof Lozenge, "tone">`. */
type Variant<C extends React.ElementType, K extends keyof React.ComponentProps<C>> = NonNullable<React.ComponentProps<C>[K]>;

/** A mountable playground plus a way for the contract test to render every declared option. */
export type PlaygroundEntry = {
  title: string;
  element: React.ReactElement;
  /** The default render and one render per declared select option. */
  previews: () => React.ReactNode[];
};

type EntryOptions<P extends PlaygroundProps> = {
  /** Gallery group the section belongs to; defaults to foundations. */
  group?: ShowcaseGroupId;
  /** Extra prop sets the contract test renders besides the defaults and each select option (e.g. `{ open: true }` for an overlay). */
  extraVariants?: Partial<P>[];
};

/** Contract-test stand-in for the kit's `set`: previews render once, so there is nothing to write back to. */
const noopSet = () => undefined;

function entry<P extends PlaygroundProps>(
  title: string,
  definition: PlaygroundDefinition<P>,
  options: EntryOptions<P> = {},
): PlaygroundEntry {
  const extra = (options.extraVariants ?? []).map((patch) => ({ ...definition.defaults, ...patch }));
  return {
    title,
    element: <Playground key={title} title={title} group={options.group} definition={definition} />,
    previews: () => [definition.defaults, ...controlVariants(definition), ...extra].map((props) => definition.render(props, noopSet)),
  };
}

// ---------------------------------------------------------------------------------------------
// Buttons

type ButtonPlaygroundProps = {
  variant: Variant<typeof Button, "variant">;
  size: Variant<typeof Button, "size">;
  disabled: boolean;
  children: string;
};

/** Pure definition, exported so the contract test can render every declared option. */
export function buttonPlayground(sampleText: string) {
  return defineControls<ButtonPlaygroundProps>({
    controls: {
      variant: { type: "select", options: ["default", "secondary", "subtle", "ghost", "destructive", "link"] },
      size: { type: "select", options: ["default", "sm", "icon", "icon-sm"] },
      disabled: { type: "boolean" },
      children: { type: "text" },
    },
    defaults: { variant: "default", size: "default", disabled: false, children: sampleText },
    render: ({ children, ...props }) => <Button {...props}>{children}</Button>,
  });
}

// ---------------------------------------------------------------------------------------------
// Fields

type FieldProps = { disabled: boolean; "aria-invalid": boolean; placeholder: string };

function fieldDefinition(kind: "input" | "textarea", t: PlaygroundTranslate) {
  const Field = kind === "input" ? Input : Textarea;
  return defineControls<FieldProps>({
    controls: { disabled: { type: "boolean" }, "aria-invalid": { type: "boolean" }, placeholder: { type: "text" } },
    defaults: { disabled: false, "aria-invalid": false, placeholder: t(kind === "input" ? "inputPlaceholder" : "textareaPlaceholder") },
    render: (props) => <Field {...props} aria-label={t(kind === "input" ? "inputLabel" : "textareaLabel")} className="w-64 max-w-full" />,
  });
}

type ToggleProps = { checked: boolean; disabled: boolean; label: string };

/** Switch and Checkbox are uncontrolled so the preview stays clickable; `key` re-seeds them when `checked` changes. */
function toggleDefinition(kind: "switch" | "checkbox", t: PlaygroundTranslate) {
  const Control = kind === "switch" ? Switch : Checkbox;
  return defineControls<ToggleProps>({
    controls: { checked: { type: "boolean" }, disabled: { type: "boolean" }, label: { type: "text" } },
    defaults: { checked: false, disabled: false, label: t("toggleSample") },
    render: ({ checked, disabled, label }) => (
      // biome-ignore lint/a11y/noLabelWithoutControl: Radix Switch and Checkbox render a button, which a wrapping label labels.
      <label className="flex items-center gap-2 text-sm">
        <Control key={String(checked)} defaultChecked={checked} disabled={disabled} />
        {label}
      </label>
    ),
  });
}

// ---------------------------------------------------------------------------------------------
// Status, priority, type, avatar

type LozengeProps = { tone: Variant<typeof Lozenge, "tone">; children: string };
type StatusLozengeProps = { category: StatusCategory; label: string };
type PriorityProps = { priority: Priority };
type TypeDotProps = { type: IssueType };
type AvatarProps = { name: string; size: "default" | "md" | "lg" };

const AVATAR_SIZE: Record<AvatarProps["size"], string | undefined> = { default: undefined, md: "size-8", lg: "size-12" };

// ---------------------------------------------------------------------------------------------
// Feedback

type ProgressProps = { value: number; max: number };
type SpinnerProps = { size: "default" | "lg" | "xl" };
type SkeletonProps = { shape: "line" | "circle" | "block" };
type EmptyStateProps = { title: string; showIcon: boolean; showAction: boolean };
type AlertProps = { variant: Variant<typeof Alert, "variant">; showIcon: boolean; title: string; description: string };

const SPINNER_SIZE: Record<SpinnerProps["size"], string | undefined> = { default: undefined, lg: "size-6", xl: "size-8" };
const SKELETON_SHAPE: Record<SkeletonProps["shape"], string> = {
  line: "h-3 w-48 max-w-full",
  circle: "size-10 rounded-full",
  block: "h-20 w-48 max-w-full",
};

/** Playgrounds under the Buttons gallery. */
export function buttonPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [entry(t("buttonTitle"), buttonPlayground(t("buttonSample")))];
}

/** Playgrounds under the Fields gallery. */
export function fieldPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(t("inputTitle"), fieldDefinition("input", t)),
    entry(t("textareaTitle"), fieldDefinition("textarea", t)),
    entry(t("switchTitle"), toggleDefinition("switch", t)),
    entry(t("checkboxTitle"), toggleDefinition("checkbox", t)),
  ];
}

/** Playgrounds under the Lozenges, priority, types and avatars gallery. */
export function statusPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(
      t("lozengeTitle"),
      defineControls<LozengeProps>({
        controls: { tone: { type: "select", options: ["neutral", "todo", "progress", "done", "danger"] }, children: { type: "text" } },
        defaults: { tone: "neutral", children: t("lozengeSample") },
        render: ({ tone, children }) => <Lozenge tone={tone}>{children}</Lozenge>,
      }),
    ),
    entry(
      t("statusLozengeTitle"),
      defineControls<StatusLozengeProps>({
        // An empty label keeps the translated default text of the status.
        controls: { category: { type: "select", options: ["todo", "doing", "done"] }, label: { type: "text" } },
        defaults: { category: "todo", label: "" },
        render: ({ category, label }) => <StatusLozenge category={category} label={label || undefined} />,
      }),
    ),
    entry(
      t("priorityIconTitle"),
      defineControls<PriorityProps>({
        controls: { priority: { type: "select", options: ["highest", "high", "medium", "low", "lowest"] } },
        defaults: { priority: "medium" },
        render: ({ priority }) => <PriorityIcon priority={priority} className="size-6" />,
      }),
    ),
    entry(
      t("typeDotTitle"),
      defineControls<TypeDotProps>({
        controls: { type: { type: "select", options: ["story", "bug", "task", "epic", "subtask"] } },
        defaults: { type: "story" },
        render: ({ type }) => <TypeDot type={type} className="size-4" />,
      }),
    ),
    entry(
      t("avatarTitle"),
      defineControls<AvatarProps>({
        controls: { name: { type: "text" }, size: { type: "select", options: ["default", "md", "lg"] } },
        // Demo person: names are user content and never translated.
        defaults: { name: "Ana Novak", size: "default" },
        render: ({ name, size }) => <UserAvatar name={name} className={AVATAR_SIZE[size]} />,
      }),
    ),
  ];
}

/** Playgrounds under the Empty and loading gallery. */
export function feedbackPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(
      t("progressTitle"),
      defineControls<ProgressProps>({
        controls: { value: { type: "number", min: 0, max: 100 }, max: { type: "number", min: 1, max: 100 } },
        defaults: { value: 40, max: 100 },
        render: ({ value, max }) => <Progress value={value} max={max} aria-label={t("progressLabel")} className="max-w-xs" />,
      }),
    ),
    entry(
      t("spinnerTitle"),
      defineControls<SpinnerProps>({
        controls: { size: { type: "select", options: ["default", "lg", "xl"] } },
        defaults: { size: "default" },
        render: ({ size }) => <Spinner className={SPINNER_SIZE[size]} />,
      }),
    ),
    entry(
      t("skeletonTitle"),
      defineControls<SkeletonProps>({
        controls: { shape: { type: "select", options: ["line", "circle", "block"] } },
        defaults: { shape: "line" },
        render: ({ shape }) => <Skeleton className={SKELETON_SHAPE[shape]} />,
      }),
    ),
    entry(
      t("emptyStateTitle"),
      defineControls<EmptyStateProps>({
        controls: { title: { type: "text" }, showIcon: { type: "boolean" }, showAction: { type: "boolean" } },
        defaults: { title: t("emptyStateSample"), showIcon: true, showAction: true },
        render: ({ title, showIcon, showAction }) => (
          <EmptyState
            title={title}
            icon={showIcon ? <Inbox /> : undefined}
            action={showAction ? <Button variant="secondary">{t("emptyStateAction")}</Button> : undefined}
            className="w-full max-w-md py-8"
          />
        ),
      }),
    ),
    entry(
      t("alertPlaygroundTitle"),
      defineControls<AlertProps>({
        controls: {
          variant: { type: "select", options: ["default", "info", "warning", "destructive"] },
          showIcon: { type: "boolean" },
          title: { type: "text" },
          description: { type: "text" },
        },
        defaults: { variant: "info", showIcon: true, title: t("alertSampleTitle"), description: t("alertSampleBody") },
        render: ({ variant, showIcon, title, description }) => (
          <Alert variant={variant} className="w-full max-w-md">
            {showIcon ? <Info aria-hidden /> : null}
            <div className="grid gap-0.5">
              <AlertTitle>{title}</AlertTitle>
              <AlertDescription>{description}</AlertDescription>
            </div>
          </Alert>
        ),
      }),
    ),
  ];
}

// ---------------------------------------------------------------------------------------------
// Phase 3: composite components. Arrays and objects are not editable, so complex props become numbers
// (how many steps, how many items) or named presets (a short or a long title) built from demo data.

type StatTileProps = { label: string; value: string; hint: string; showIcon: boolean };
type StepperProps = { steps: number; current: number };
type PaginationProps = { total: number; pageSize: number; label: string };
type SetupChecklistProps = { steps: number; done: number; title: string; showActions: boolean; disabled: boolean };
type IssueCardProps = {
  title: "short" | "long";
  type: IssueType;
  priority: Priority;
  points: number;
  epic: boolean;
  assignee: boolean;
  blocked: boolean;
  selected: boolean;
  checklist: boolean;
  due: boolean;
};

const STEPPER_STEP_KEYS = ["stepperStep1", "stepperStep2", "stepperStep3", "stepperStep4", "stepperStep5"] as const;
const SETUP_STEP_KEYS = ["setupStep1", "setupStep2", "setupStep3", "setupStep4", "setupStep5"] as const;

/** Pagination is driven by a hook, so the preview is a component; `key` restarts it on page 1 when the list shape changes. */
function PaginationPreview({ total, pageSize, label, singlePage }: PaginationProps & { singlePage: string }) {
  const items = React.useMemo(() => Array.from({ length: total }, (_, index) => index), [total]);
  const paging = usePagination(items, pageSize);
  return (
    <div className="w-full max-w-md rounded-lg border border-border bg-background">
      <Pagination
        page={paging.page}
        pageCount={paging.pageCount}
        from={paging.from}
        to={paging.to}
        total={paging.total}
        onPageChange={paging.setPage}
        label={label || undefined}
        className="border-t-0"
      />
      {paging.pageCount <= 1 ? <p className="px-3 py-2 text-xs text-muted-foreground">{singlePage}</p> : null}
    </div>
  );
}

/** Radix overlays are controlled by the `open` control; closing from inside (X, Escape, overlay click) writes `open: false` back. */
const DIALOG_WIDTH = { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-lg" } as const;

type DialogPlaygroundProps = { open: boolean; width: keyof typeof DIALOG_WIDTH; showClose: boolean; title: string; description: string };
type SheetPlaygroundProps = { open: boolean; side: "right" | "left"; title: string; description: string };
type PopoverPlaygroundProps = { open: boolean; align: "start" | "center" | "end"; content: string };
type SelectPlaygroundProps = { open: boolean; disabled: boolean; "aria-invalid": boolean; placeholder: string };

/** Playgrounds for the composite UI components that have no adjustable gallery yet. */
export function compositePlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(
      t("statTileTitle"),
      defineControls<StatTileProps>({
        // An empty hint hides the hint line, as in the component.
        controls: { label: { type: "text" }, value: { type: "text" }, hint: { type: "text" }, showIcon: { type: "boolean" } },
        defaults: { label: t("statTileLabel"), value: "42", hint: t("statTileHint"), showIcon: true },
        render: ({ label, value, hint, showIcon }) => (
          <StatTile
            label={label}
            value={value}
            hint={hint || undefined}
            icon={showIcon ? <ListChecks /> : undefined}
            className="w-56 max-w-full"
          />
        ),
      }),
    ),
    entry(
      t("stepperTitle"),
      defineControls<StepperProps>({
        // `current` past the last step shows every step as done.
        controls: { steps: { type: "number", min: 2, max: 5 }, current: { type: "number", min: 0, max: 5 } },
        defaults: { steps: 3, current: 1 },
        render: ({ steps, current }) => (
          <Stepper
            className="w-full max-w-lg"
            current={current}
            steps={STEPPER_STEP_KEYS.slice(0, steps).map((key) => ({ id: key, label: t(key) }))}
          />
        ),
      }),
    ),
    entry(
      t("paginationTitle"),
      defineControls<PaginationProps>({
        // An empty label keeps the translated default noun ("items").
        controls: { total: { type: "number", min: 0, max: 500 }, pageSize: { type: "number", min: 1, max: 100 }, label: { type: "text" } },
        defaults: { total: 120, pageSize: 25, label: "" },
        render: (props) => <PaginationPreview key={`${props.total}-${props.pageSize}`} {...props} singlePage={t("paginationSinglePage")} />,
      }),
    ),
    entry(
      t("setupChecklistTitle"),
      defineControls<SetupChecklistProps>({
        // Steps are demo data; `done` marks the first N of them. An empty title keeps the translated default.
        controls: {
          steps: { type: "number", min: 0, max: 5 },
          done: { type: "number", min: 0, max: 5 },
          title: { type: "text" },
          showActions: { type: "boolean" },
          disabled: { type: "boolean" },
        },
        defaults: { steps: 4, done: 1, title: "", showActions: true, disabled: false },
        render: ({ steps, done, title, showActions, disabled }, set) => (
          <SetupChecklist
            className="w-full max-w-sm"
            title={title || undefined}
            disabled={disabled}
            steps={SETUP_STEP_KEYS.slice(0, steps).map((key, index) => ({ id: key, label: t(key), done: index < done }))}
            // Completing any step in the preview just advances the control by one.
            onStep={showActions ? () => set({ done: Math.min(done + 1, steps) }) : undefined}
          />
        ),
      }),
    ),
  ];
}

/** Playground under the Issue card gallery. */
export function issueCardPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(
      t("issueCardTitle"),
      defineControls<IssueCardProps>({
        // `title` picks one of two demo titles; `points` of 0 hides the points badge.
        controls: {
          title: { type: "select", options: ["short", "long"] },
          type: { type: "select", options: ["story", "bug", "task", "epic", "subtask"] },
          priority: { type: "select", options: ["highest", "high", "medium", "low", "lowest"] },
          points: { type: "number", min: 0, max: 99 },
          epic: { type: "boolean" },
          assignee: { type: "boolean" },
          blocked: { type: "boolean" },
          selected: { type: "boolean" },
          checklist: { type: "boolean" },
          due: { type: "boolean" },
        },
        defaults: {
          title: "short",
          type: "story",
          priority: "medium",
          points: 5,
          epic: true,
          assignee: true,
          blocked: false,
          selected: false,
          checklist: false,
          due: false,
        },
        render: (props) => (
          <div className="w-full max-w-xs">
            <IssueCard
              projectKey="ENG"
              number={38}
              title={t(props.title === "short" ? "issueCardShort" : "issueCardLong")}
              type={props.type}
              priority={props.priority}
              points={props.points > 0 ? props.points : null}
              epic={props.epic ? t("issueCardEpic") : null}
              // Demo person: names are user content and never translated.
              assignee={props.assignee ? { id: "u2", name: "Ana Novak" } : null}
              blocked={props.blocked}
              selected={props.selected}
              checklist={props.checklist ? { done: 2, total: 5 } : undefined}
              dueLabel={props.due ? t("issueCardDue") : undefined}
            />
          </div>
        ),
      }),
      { group: "issues" },
    ),
  ];
}

/** Playgrounds under the Overlays gallery. Each is controlled by an `open` switch that stays in sync when the overlay closes itself. */
export function overlayPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    entry(
      t("dialogTitle"),
      defineControls<DialogPlaygroundProps>({
        controls: {
          open: { type: "boolean" },
          width: { type: "select", options: ["sm", "md", "lg"] },
          showClose: { type: "boolean" },
          title: { type: "text" },
          description: { type: "text" },
        },
        defaults: { open: false, width: "md", showClose: true, title: t("dialogSampleTitle"), description: t("dialogSampleBody") },
        render: ({ open, width, showClose, title, description }, set) => (
          <Dialog open={open} onOpenChange={(next) => set({ open: next })}>
            <DialogTrigger asChild>
              <Button variant="secondary">{t("dialogOpen")}</Button>
            </DialogTrigger>
            <DialogContent showClose={showClose} className={DIALOG_WIDTH[width]}>
              <DialogHeader>
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription>{description}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary">{t("overlayCancel")}</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ),
      }),
      { extraVariants: [{ open: true }] },
    ),
    entry(
      t("sheetTitle"),
      defineControls<SheetPlaygroundProps>({
        controls: {
          open: { type: "boolean" },
          side: { type: "select", options: ["right", "left"] },
          title: { type: "text" },
          description: { type: "text" },
        },
        defaults: { open: false, side: "right", title: t("sheetSampleTitle"), description: t("sheetSampleBody") },
        render: ({ open, side, title, description }, set) => (
          <Sheet open={open} onOpenChange={(next) => set({ open: next })}>
            <SheetTrigger asChild>
              <Button variant="secondary">{t("sheetOpen")}</Button>
            </SheetTrigger>
            <SheetContent side={side}>
              <SheetHeader>
                <SheetTitle>{title}</SheetTitle>
                <SheetDescription>{description}</SheetDescription>
              </SheetHeader>
            </SheetContent>
          </Sheet>
        ),
      }),
      { extraVariants: [{ open: true }] },
    ),
    entry(
      t("popoverTitle"),
      defineControls<PopoverPlaygroundProps>({
        controls: { open: { type: "boolean" }, align: { type: "select", options: ["start", "center", "end"] }, content: { type: "text" } },
        defaults: { open: false, align: "start", content: t("popoverSample") },
        render: ({ open, align, content }, set) => (
          <Popover open={open} onOpenChange={(next) => set({ open: next })}>
            <PopoverTrigger asChild>
              <Button variant="secondary">{t("popoverOpen")}</Button>
            </PopoverTrigger>
            {/* A click on the controls panel is not an outside click, so the `open` switch can close what it opened. */}
            <PopoverContent align={align} onInteractOutside={keepOpenForControls}>
              {content}
            </PopoverContent>
          </Popover>
        ),
      }),
      { extraVariants: [{ open: true }] },
    ),
    entry(
      t("selectTitle"),
      defineControls<SelectPlaygroundProps>({
        controls: {
          open: { type: "boolean" },
          disabled: { type: "boolean" },
          "aria-invalid": { type: "boolean" },
          placeholder: { type: "text" },
        },
        defaults: { open: false, disabled: false, "aria-invalid": false, placeholder: t("selectPlaceholder") },
        render: ({ open, disabled, "aria-invalid": invalid, placeholder }, set) => (
          <Select open={open} onOpenChange={(next) => set({ open: next })} disabled={disabled}>
            <SelectTrigger aria-label={t("selectLabel")} aria-invalid={invalid} className="w-48">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todo">{t("selectOptionTodo")}</SelectItem>
              <SelectItem value="doing">{t("selectOptionDoing")}</SelectItem>
              <SelectItem value="done">{t("selectOptionDone")}</SelectItem>
            </SelectContent>
          </Select>
        ),
      }),
      { extraVariants: [{ open: true }] },
    ),
  ];
}

/** Every playground, for the contract test. */
export function allPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [
    ...buttonPlaygrounds(t),
    ...fieldPlaygrounds(t),
    ...statusPlaygrounds(t),
    ...feedbackPlaygrounds(t),
    ...compositePlaygrounds(t),
    ...issueCardPlaygrounds(t),
    ...overlayPlaygrounds(t),
  ];
}

/** Interactive playgrounds, each registered next to its static gallery. Demo data only: this page is public. */
export function ButtonPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{buttonPlaygrounds(t).map((item) => item.element)}</>;
}

export function FieldPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{fieldPlaygrounds(t).map((item) => item.element)}</>;
}

export function StatusPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{statusPlaygrounds(t).map((item) => item.element)}</>;
}

export function FeedbackPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{feedbackPlaygrounds(t).map((item) => item.element)}</>;
}

export function CompositePlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{compositePlaygrounds(t).map((item) => item.element)}</>;
}

export function IssueCardPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{issueCardPlaygrounds(t).map((item) => item.element)}</>;
}

export function OverlayPlaygrounds() {
  const t = useTranslations("showcase.playground");
  return <>{overlayPlaygrounds(t).map((item) => item.element)}</>;
}
