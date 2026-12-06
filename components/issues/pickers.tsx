"use client";

import { CalendarDays, Check, ChevronDown, CircleDot, Tag, UserRound } from "lucide-react";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, type StatusKey, StatusLozenge } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type IssuePerson = { id: string; name: string; avatarUrl?: string | null };
export type SprintOption = { id: string; name: string; state?: "active" | "future" | "completed" };
export type LabelOption = { id: string; name: string };
export type ParentOption = { id: string; projectKey: string; number: number; title: string };

export const DEMO_PEOPLE: IssuePerson[] = [
  { id: "u1", name: "Rafi Sayed" },
  { id: "u2", name: "Ana Novak" },
  { id: "u3", name: "Kenji Tanaka" },
];
export const DEMO_SPRINTS: SprintOption[] = [
  { id: "s12", name: "Sprint 12", state: "active" },
  { id: "s13", name: "Sprint 13", state: "future" },
];
export const DEMO_LABELS: LabelOption[] = [
  { id: "auth", name: "auth" },
  { id: "frontend", name: "frontend" },
  { id: "a11y", name: "accessibility" },
];
export const DEMO_PARENTS: ParentOption[] = [{ id: "p1", projectKey: "ENG", number: 12, title: "Account security epic" }];

type Option<T extends string | number> = { value: T; label: string; icon?: React.ReactNode; badge?: React.ReactNode };
type PickerProps<T extends string | number | string[]> = {
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  className?: string;
};

/** Shared popover shell for every single-select field picker. */
function OptionPicker<T extends string | number>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
}: PickerProps<T> & { label: string; options: Option<T>[] }) {
  const [internal, setInternal] = React.useState<T | undefined>(defaultValue);
  const [open, setOpen] = React.useState(false);
  const current = value !== undefined ? value : internal;
  const selected = options.find((option) => option.value === current);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={`${label}: ${selected?.label ?? "none"}`}
          className={cn(
            "inline-flex h-8 max-w-full items-center gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            {selected ? (selected.badge ?? selected.label) : <span className="text-muted-foreground">None</span>}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
        <div data-slot="picker-options" role="menu" aria-label={label} className="flex flex-col">
          {options.map((option) => {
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

const STATUS_OPTIONS: Option<StatusKey>[] = [
  { value: "todo", label: "To do", badge: <StatusLozenge status="todo" /> },
  { value: "in_progress", label: "In progress", badge: <StatusLozenge status="in_progress" /> },
  { value: "done", label: "Done", badge: <StatusLozenge status="done" /> },
];
const PRIORITY_OPTIONS: Option<Priority>[] = [
  { value: "highest", label: "Highest", icon: <PriorityIcon priority="highest" /> },
  { value: "high", label: "High", icon: <PriorityIcon priority="high" /> },
  { value: "medium", label: "Medium", icon: <PriorityIcon priority="medium" /> },
  { value: "low", label: "Low", icon: <PriorityIcon priority="low" /> },
];
const TYPE_OPTIONS: Option<IssueType>[] = [
  { value: "story", label: "Story", icon: <TypeDot type="story" /> },
  { value: "bug", label: "Bug", icon: <TypeDot type="bug" /> },
  { value: "task", label: "Task", icon: <TypeDot type="task" /> },
  { value: "epic", label: "Epic", icon: <TypeDot type="epic" /> },
];
const ESTIMATE_OPTIONS: Option<number>[] = [0, 1, 2, 3, 5, 8, 13].map((points) => ({
  value: points,
  label: `${points} points`,
  badge: <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-xs">{points}</span>,
}));

function StatusPicker(props: PickerProps<StatusKey>) {
  return <OptionPicker label="Status" options={STATUS_OPTIONS} defaultValue="todo" {...props} />;
}
function PriorityPicker(props: PickerProps<Priority>) {
  return <OptionPicker label="Priority" options={PRIORITY_OPTIONS} defaultValue="medium" {...props} />;
}
function TypePicker(props: PickerProps<IssueType>) {
  return <OptionPicker label="Issue type" options={TYPE_OPTIONS} defaultValue="task" {...props} />;
}
function EstimatePicker(props: PickerProps<number>) {
  return <OptionPicker label="Estimate (points)" options={ESTIMATE_OPTIONS} defaultValue={3} {...props} />;
}

function AssigneePicker({ users = DEMO_PEOPLE, ...props }: PickerProps<string> & { users?: IssuePerson[] }) {
  const options: Option<string>[] = [{ value: "", label: "Unassigned", icon: <UserRound className="size-4 text-muted-foreground" /> }];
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
  return <OptionPicker label="Assignee" options={options} {...props} />;
}

function SprintPicker({ sprints = DEMO_SPRINTS, ...props }: PickerProps<string> & { sprints?: SprintOption[] }) {
  const options: Option<string>[] = sprints.map((sprint) => ({
    value: sprint.id,
    label: sprint.name,
    icon: sprint.state === "active" ? <CircleDot className="size-4 text-primary" /> : <span className="size-4" />,
    badge: (
      <span className="flex items-center gap-1 truncate">
        {sprint.name}
        {sprint.state === "active" ? <Lozenge>Active</Lozenge> : null}
      </span>
    ),
  }));
  return <OptionPicker label="Sprint" options={options} {...props} />;
}

function ParentPicker({ parents = DEMO_PARENTS, ...props }: PickerProps<string> & { parents?: ParentOption[] }) {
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
  return <OptionPicker label="Parent" options={[{ value: "", label: "No parent" }, ...options]} {...props} />;
}

function LabelsPicker(props: PickerProps<string[]> & { labels?: LabelOption[] }) {
  const labels = props.labels ?? DEMO_LABELS;
  const [internal, setInternal] = React.useState<string[]>(props.defaultValue ?? []);
  const [open, setOpen] = React.useState(false);
  const current = props.value ?? internal;
  const toggle = (id: string) => {
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    if (props.value === undefined) setInternal(next);
    props.onValueChange?.(next);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={`Labels: ${current.length ? current.join(", ") : "none"}`}
          className={cn(
            "inline-flex h-8 max-w-full items-center gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            props.className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            {current.length > 0 &&
              current.slice(0, 2).map((id) => <Lozenge key={id}>{labels.find((label) => label.id === id)?.name ?? id}</Lozenge>)}
            {current.length > 2 ? <span className="text-xs text-muted-foreground">+{current.length - 2}</span> : null}
            {current.length === 0 ? (
              <span className="flex items-center gap-1 text-muted-foreground">
                <Tag className="size-4" /> Add labels
              </span>
            ) : null}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-52 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Labels</p>
        {labels.map((label) => (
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
      </PopoverContent>
    </Popover>
  );
}

function isoDate(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function DueDatePicker(props: PickerProps<string>) {
  const [internal, setInternal] = React.useState(props.defaultValue ?? "");
  const [open, setOpen] = React.useState(false);
  const current = props.value ?? internal;
  const setDate = (iso: string) => {
    if (props.value === undefined) setInternal(iso);
    props.onValueChange?.(iso);
    setOpen(false);
  };
  const label = current ? new Date(`${current}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Set due date";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={`Due date: ${current || "none"}`}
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
        <Input type="date" aria-label="Due date" value={current} onChange={(event) => setDate(event.target.value)} />
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" onClick={() => setDate(isoDate(0))} className="h-7 rounded-md px-2 text-xs hover:bg-accent">
            Today
          </button>
          <button type="button" onClick={() => setDate(isoDate(7))} className="h-7 rounded-md px-2 text-xs hover:bg-accent">
            Next week
          </button>
          <button type="button" onClick={() => setDate("")} className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent">
            Clear
          </button>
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
