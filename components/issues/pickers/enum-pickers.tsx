"use client";

import { useTranslations } from "next-intl";
import type { IssueType, Priority } from "@/components/ui/issue-meta";
import { PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { type Option, OptionPicker, type PickerProps } from "./option-picker";

export function StatusPicker(props: PickerProps<StatusKey>) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const options: Option<StatusKey>[] = [
    { value: "todo", label: te("issueStatus.todo"), badge: <StatusLozenge status="todo" /> },
    { value: "in_progress", label: te("issueStatus.in_progress"), badge: <StatusLozenge status="in_progress" /> },
    { value: "done", label: te("issueStatus.done"), badge: <StatusLozenge status="done" /> },
  ];
  return <OptionPicker label={t("status")} options={options} {...props} />;
}
export function PriorityPicker(props: PickerProps<Priority>) {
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
export function TypePicker(props: PickerProps<IssueType>) {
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
export function EstimatePicker(props: PickerProps<number | null>) {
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
