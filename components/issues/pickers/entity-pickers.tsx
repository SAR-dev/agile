"use client";

import { CircleDot, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { type Option, OptionPicker, type PickerProps } from "./option-picker";
import type { IssuePerson, ParentOption, SprintOption } from "./types";

export function AssigneePicker({ users = [], ...props }: PickerProps<string> & { users?: IssuePerson[] }) {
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

export function SprintPicker({ sprints = [], ...props }: PickerProps<string> & { sprints?: SprintOption[] }) {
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

export function ParentPicker({ parents = [], ...props }: PickerProps<string> & { parents?: ParentOption[] }) {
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
