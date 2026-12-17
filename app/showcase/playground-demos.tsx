"use client";

import { Inbox, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { controlVariants, defineControls, Playground, type PlaygroundDefinition, type PlaygroundProps } from "./playground";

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

function entry<P extends PlaygroundProps>(title: string, definition: PlaygroundDefinition<P>): PlaygroundEntry {
  return {
    title,
    element: <Playground key={title} title={title} definition={definition} />,
    previews: () => [definition.defaults, ...controlVariants(definition)].map((props) => definition.render(props)),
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

/** Every playground, for the contract test. */
export function allPlaygrounds(t: PlaygroundTranslate): PlaygroundEntry[] {
  return [...buttonPlaygrounds(t), ...fieldPlaygrounds(t), ...statusPlaygrounds(t), ...feedbackPlaygrounds(t)];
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
