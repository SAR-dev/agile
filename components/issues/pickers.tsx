"use client";

import { CalendarDays, Check, ChevronDown, CircleDot, Plus, Search, Tag, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, type StatusKey, StatusLozenge } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type IssuePerson = { id: string; name: string; avatarUrl?: string | null };
/** The database sprint states; `planned` was previously called `future` here. */
export type SprintOption = { id: string; name: string; state?: "planned" | "active" | "completed" };
export type LabelOption = { id: string; name: string };
export type ParentOption = { id: string; projectKey: string; number: number; title: string };

/** The database enums are wider than the visual set; narrow them before rendering. */
export function toIssueType(value: string): IssueType {
  return value === "story" || value === "bug" || value === "epic" || value === "subtask" ? value : "task";
}
export function toPriority(value: string): Priority {
  return value === "highest" || value === "high" || value === "low" || value === "lowest" ? value : "medium";
}
export function toStatus(value: string): StatusKey {
  return value === "in_progress" || value === "done" ? value : "todo";
}

type Option<T extends string | number | null> = { value: T; label: string; icon?: React.ReactNode; badge?: React.ReactNode };
type PickerProps<T extends string | number | null | string[]> = {
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  className?: string;
};

/** Shared popover shell for every single-select field picker. Calls back with the real id. */
function OptionPicker<T extends string | number | null>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
}: PickerProps<T> & { label: string; options: Option<T>[] }) {
  const t = useTranslations("issues");
  const [internal, setInternal] = React.useState<T | undefined>(defaultValue);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const current = value !== undefined ? value : internal;
  const selected = options.find((option) => option.value === current);
  // Short lists are quicker to scan; anything longer gets type-to-search.
  const searchable = options.length > 6;
  const needle = query.trim().toLowerCase();
  const visible = searchable && needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={t("pickerAria", { label, value: selected?.label ?? t("none") })}
          className={cn(
            "inline-flex h-8 max-w-full items-center gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            {selected ? (selected.badge ?? selected.label) : <span className="text-muted-foreground">{t("none")}</span>}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
        {searchable ? (
          <div className="relative mb-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPickerPlaceholder", { label })}
              aria-label={t("searchPickerAria", { label })}
              className="h-7 pl-7 text-xs"
            />
          </div>
        ) : null}
        <div
          data-slot="picker-options"
          role="menu"
          aria-label={label}
          className="flex max-h-64 flex-col overflow-y-auto overscroll-contain"
        >
          {visible.length === 0 ? <p className="px-1.5 py-2 text-xs text-muted-foreground">{t("noMatches")}</p> : null}
          {visible.map((option) => {
            const active = option.value === current;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  if (value === undefined) setInternal(option.value);
                  onValueChange?.(option.value);
                  setOpen(false);
                }}
                className="flex h-8 items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
              >
                {option.icon ?? <span className="size-4" />}
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active ? <Check className="size-4 shrink-0 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function StatusPicker(props: PickerProps<StatusKey>) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const options: Option<StatusKey>[] = [
    { value: "todo", label: te("issueStatus.todo"), badge: <StatusLozenge status="todo" /> },
    { value: "in_progress", label: te("issueStatus.in_progress"), badge: <StatusLozenge status="in_progress" /> },
    { value: "done", label: te("issueStatus.done"), badge: <StatusLozenge status="done" /> },
  ];
  return <OptionPicker label={t("status")} options={options} {...props} />;
}
function PriorityPicker(props: PickerProps<Priority>) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const options: Option<Priority>[] = [
    { value: "highest", label: te("priority.highest"), icon: <PriorityIcon priority="highest" /> },
    { value: "high", label: te("priority.high"), icon: <PriorityIcon priority="high" /> },
    { value: "medium", label: te("priority.medium"), icon: <PriorityIcon priority="medium" /> },
    { value: "low", label: te("priority.low"), icon: <PriorityIcon priority="low" /> },
    { value: "lowest", label: te("priority.lowest"), icon: <PriorityIcon priority="lowest" /> },
  ];
  return <OptionPicker label={t("priority")} options={options} {...props} />;
}
function TypePicker(props: PickerProps<IssueType>) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const options: Option<IssueType>[] = [
    { value: "story", label: te("issueType.story"), icon: <TypeDot type="story" /> },
    { value: "bug", label: te("issueType.bug"), icon: <TypeDot type="bug" /> },
    { value: "task", label: te("issueType.task"), icon: <TypeDot type="task" /> },
    { value: "epic", label: te("issueType.epic"), icon: <TypeDot type="epic" /> },
    { value: "subtask", label: te("issueType.subtask"), icon: <TypeDot type="subtask" /> },
  ];
  return <OptionPicker label={t("type")} options={options} {...props} />;
}
function EstimatePicker(props: PickerProps<number | null>) {
  const t = useTranslations("issues");
  const options: Option<number | null>[] = [
    { value: null, label: t("none") },
    ...[0, 1, 2, 3, 5, 8, 13].map(
      (points): Option<number | null> => ({
        value: points,
        label: t("points", { count: points }),
        badge: (
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-xs">{points}</span>
        ),
      }),
    ),
  ];
  return <OptionPicker label={t("estimatePoints")} options={options} {...props} />;
}

function AssigneePicker({ users = [], ...props }: PickerProps<string> & { users?: IssuePerson[] }) {
  const t = useTranslations("issues");
  const options: Option<string>[] = [{ value: "", label: t("unassigned"), icon: <UserRound className="size-4 text-muted-foreground" /> }];
  for (const user of users) {
    const avatar = <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-5" />;
    options.push({
      value: user.id,
      label: user.name,
      icon: avatar,
      badge: (
        <span className="flex items-center gap-1.5 truncate">
          {avatar}
          {user.name}
        </span>
      ),
    });
  }
  return <OptionPicker label={t("assignee")} options={options} {...props} />;
}

function SprintPicker({ sprints = [], ...props }: PickerProps<string> & { sprints?: SprintOption[] }) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const options: Option<string>[] = sprints.map((sprint) => ({
    value: sprint.id,
    label: sprint.name,
    icon: sprint.state === "active" ? <CircleDot className="size-4 text-primary" /> : <span className="size-4" />,
    badge: (
      <span className="flex items-center gap-1 truncate">
        {sprint.name}
        {sprint.state === "active" ? <Lozenge>{te("sprintState.active")}</Lozenge> : null}
      </span>
    ),
  }));
  return <OptionPicker label={t("sprint")} options={options} {...props} />;
}

function ParentPicker({ parents = [], ...props }: PickerProps<string> & { parents?: ParentOption[] }) {
  const t = useTranslations("issues");
  const options: Option<string>[] = parents.map((parent) => ({
    value: parent.id,
    label: parent.title,
    icon: <IssueKey projectKey={parent.projectKey} number={parent.number} />,
    badge: (
      <span className="flex items-center gap-1 truncate">
        <IssueKey projectKey={parent.projectKey} number={parent.number} />
        {parent.title}
      </span>
    ),
  }));
  return <OptionPicker label={t("parent")} options={[{ value: "", label: t("noParent") }, ...options]} {...props} />;
}

function LabelsPicker({
  labels = [],
  onCreate,
  ...props
}: PickerProps<string[]> & { labels?: LabelOption[]; onCreate?: (name: string) => void }) {
  const t = useTranslations("issues");
  const [internal, setInternal] = React.useState<string[]>(props.defaultValue ?? []);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const current = props.value ?? internal;
  const currentNames = current.map((id) => labels.find((label) => label.id === id)?.name ?? id);
  const toggle = (id: string) => {
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    if (props.value === undefined) setInternal(next);
    props.onValueChange?.(next);
  };
  const needle = query.trim();
  const visible = needle ? labels.filter((label) => label.name.toLowerCase().includes(needle.toLowerCase())) : labels;
  const exists = labels.some((label) => label.name.toLowerCase() === needle.toLowerCase());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={t("labelsAria", { value: currentNames.length ? currentNames.join(", ") : t("none") })}
          className={cn(
            "inline-flex h-8 max-w-full items-center gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            props.className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            {current.slice(0, 2).map((id) => (
              <Lozenge key={id}>{labels.find((label) => label.id === id)?.name ?? id}</Lozenge>
            ))}
            {current.length > 2 ? <span className="text-xs text-muted-foreground">+{current.length - 2}</span> : null}
            {current.length === 0 ? (
              <span className="flex items-center gap-1 text-muted-foreground">
                <Tag className="size-4" /> {t("addLabels")}
              </span>
            ) : null}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{t("labelsField")}</p>
        <div className="relative mb-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchLabelsPlaceholder")}
            aria-label={t("searchLabels")}
            className="h-7 pl-7 text-xs"
          />
        </div>
        {visible.length === 0 ? <p className="px-1.5 py-2 text-xs text-muted-foreground">{t("noMatches")}</p> : null}
        {visible.map((label) => (
          <button
            key={label.id}
            type="button"
            aria-pressed={current.includes(label.id)}
            onClick={() => toggle(label.id)}
            className="flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent"
          >
            <span className="flex size-4 items-center justify-center">
              {current.includes(label.id) ? <Check className="size-4 text-primary" /> : null}
            </span>
            <span className="truncate">{label.name}</span>
          </button>
        ))}
        {onCreate && needle && !exists ? (
          <button
            type="button"
            onClick={() => {
              onCreate(needle);
              setQuery("");
            }}
            className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border border-dashed border-border-strong px-1.5 text-left text-sm outline-none hover:bg-accent"
          >
            <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="truncate">{t("createLabel", { name: needle })}</span>
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * A date input emits intermediate values while the year is still being typed
 * (`0002-12-15` for a half-typed 2026), so the value is only committed from a local
 * draft on Enter or Apply — never on each keystroke.
 */
function plausibleIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 2999) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function DueDatePicker(props: PickerProps<string>) {
  const t = useTranslations("issues");
  const [internal, setInternal] = React.useState(props.defaultValue ?? "");
  const [open, setOpen] = React.useState(false);
  const current = props.value ?? internal;
  const [draft, setDraft] = React.useState(current);
  React.useEffect(() => setDraft(current), [current]);
  const commit = (iso: string) => {
    if (props.value === undefined) setInternal(iso);
    props.onValueChange?.(iso);
  };
  const apply = () => {
    if (!plausibleIsoDate(draft)) return;
    commit(draft);
    setOpen(false);
  };
  const label = current || t("setDueDate");
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Closing without applying throws the half-typed draft away.
        if (!next) setDraft(current);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={t("dueDateAria", { value: current || t("none") })}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            props.className,
          )}
        >
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span className={current ? "" : "text-muted-foreground"}>{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-2">
        <Input
          type="date"
          aria-label={t("dueDate")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              apply();
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setDraft("");
              commit("");
              setOpen(false);
            }}
            className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent"
          >
            {t("clear")}
          </button>
          <Button type="button" size="sm" disabled={!plausibleIsoDate(draft)} onClick={apply}>
            {t("apply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export {
  AssigneePicker,
  DueDatePicker,
  EstimatePicker,
  LabelsPicker,
  ParentPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
};
