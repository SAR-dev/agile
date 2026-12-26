"use client";

import { useTranslations } from "next-intl";
import type { StatusCategory } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import type { Priority } from "@/components/ui/ticket-meta";
import { PriorityIcon, TypeDot } from "@/components/ui/ticket-meta";
import { type Option, OptionPicker, type PickerProps } from "./option-picker";

export type StatusOption = { key: string; name: string; category: StatusCategory };

/** Status picker over the workspace's statuses; falls back to the classic three when none are passed (demos). */
export function StatusPicker({ statuses, ...props }: PickerProps<string> & { statuses?: StatusOption[] }) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const source: StatusOption[] =
    statuses && statuses.length > 0
      ? statuses
      : [
          { key: "todo", name: te("ticketStatus.todo"), category: "todo" },
          { key: "in_progress", name: te("ticketStatus.in_progress"), category: "doing" },
          { key: "done", name: te("ticketStatus.done"), category: "done" },
        ];
  const options: Option<string>[] = source.map((status) => ({
    value: status.key,
    label: status.name,
    badge: <StatusLozenge category={status.category} label={status.name} />,
  }));
  return <OptionPicker label={t("status")} options={options} {...props} />;
}
export function PriorityPicker(props: PickerProps<Priority>) {
  const t = useTranslations("tickets");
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
export function TypePicker({ types, ...props }: PickerProps<string> & { types?: { key: string; name: string; color: string }[] }) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const source =
    types && types.length > 0
      ? types
      : [
          { key: "story", name: te("ticketType.story"), color: "story" },
          { key: "bug", name: te("ticketType.bug"), color: "bug" },
          { key: "task", name: te("ticketType.task"), color: "task" },
          { key: "epic", name: te("ticketType.epic"), color: "epic" },
          { key: "subtask", name: te("ticketType.subtask"), color: "task" },
        ];
  const options: Option<string>[] = source.map((option) => ({
    value: option.key,
    label: option.name,
    icon: <TypeDot type={option.key} color={option.color} label={option.name} />,
  }));
  return <OptionPicker label={t("type")} options={options} {...props} />;
}
export function EstimatePicker(props: PickerProps<number | null>) {
  const t = useTranslations("tickets");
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
