"use client";

import { CircleDot, UserCheck, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey } from "@/components/ui/ticket-meta";
import { type Option, OptionPicker, type PickerProps } from "./option-picker";
import type { ComponentOption, ParentOption, ReleaseOption, SprintOption, TicketPerson } from "./types";

export function AssigneePicker({
  users = [],
  currentUserId,
  ...props
}: PickerProps<string> & {
  users?: TicketPerson[];
  /** Pass it to offer "Assign to me". Left out where the picker holds something other than the assignee. */
  currentUserId?: string | undefined;
}) {
  const t = useTranslations("tickets");
  const options: Option<string>[] = [{ value: "", label: t("unassigned"), icon: <UserRound className="size-4 text-muted-foreground" /> }];
  const current = props.value ?? props.defaultValue;
  // The current assignee stays listed after deactivation, so the field still names them.
  const offered = users.filter((user) => !user.deactivated || user.id === current);
  // Only someone who could be picked from the list can pick themselves.
  const canTake = users.some((user) => user.id === currentUserId && !user.deactivated);
  const shortcut =
    currentUserId && canTake
      ? { value: currentUserId, label: t("assignToMe"), icon: <UserCheck className="size-4 text-muted-foreground" /> }
      : undefined;
  for (const user of offered) {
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
  return <OptionPicker label={t("assignee")} options={options} shortcut={shortcut} {...props} />;
}

export function SprintPicker({ sprints = [], ...props }: PickerProps<string> & { sprints?: SprintOption[] }) {
  const t = useTranslations("tickets");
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

export function ReleasePicker({ releases = [], ...props }: PickerProps<string> & { releases?: ReleaseOption[] }) {
  const t = useTranslations("tickets");
  const options: Option<string>[] = [
    { value: "", label: t("none") },
    ...releases.map((release) => ({ value: release.id, label: release.name })),
  ];
  return <OptionPicker label={t("release")} options={options} {...props} />;
}

export function ComponentPicker({ components = [], ...props }: PickerProps<string> & { components?: ComponentOption[] }) {
  const t = useTranslations("tickets");
  const options: Option<string>[] = [
    { value: "", label: t("none") },
    ...components.map((component) => ({ value: component.id, label: component.name })),
  ];
  return <OptionPicker label={t("component")} options={options} {...props} />;
}

export function ParentPicker({ parents = [], ...props }: PickerProps<string> & { parents?: ParentOption[]; trigger?: React.ReactElement }) {
  const t = useTranslations("tickets");
  const options: Option<string>[] = parents.map((parent) => ({
    value: parent.id,
    label: parent.title,
    icon: <TicketKey projectKey={parent.projectKey} number={parent.number} />,
    badge: (
      <span className="flex items-center gap-1 truncate">
        <TicketKey projectKey={parent.projectKey} number={parent.number} />
        {parent.title}
      </span>
    ),
  }));
  return <OptionPicker label={t("parent")} options={[{ value: "", label: t("noParent") }, ...options]} {...props} />;
}
