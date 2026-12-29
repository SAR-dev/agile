"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTicketOptionsAction } from "@/app/actions/tickets";
import type { ProjectFieldView } from "@/lib/projects/fields";
import type { ParentRule } from "@/lib/workspaces/ticket-types";
import type { LabelOption, ParentOption, SprintOption, TicketPerson } from "./pickers/types";

export type CreateTicketOptionsData = {
  /** Unknown until the options have loaded. */
  currentUserId?: string;
  projects: { key: string; name: string }[];
  statuses: { key: string; name: string }[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  people: TicketPerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
  types: { id: string; key: string; name: string; color: string; parentRule: ParentRule }[];
  fields: ProjectFieldView[];
  templates: { id: string; name: string; typeKey: string; title: string; isDefault: boolean }[];
};

export function useCreateTicketOptions({
  isOpen,
  workspaceId,
  projectKey,
  key,
  setKey,
  initial,
}: {
  isOpen: boolean;
  workspaceId?: string;
  projectKey?: string;
  key: string;
  setKey: React.Dispatch<React.SetStateAction<string>>;
  initial: CreateTicketOptionsData;
}) {
  const terr = useTranslations("errors");
  const [options, setOptions] = React.useState(initial);

  // Every entry point offers the same options: they are fetched for the selected
  // project whenever the dialog opens or the project changes. Failures keep
  // the previous options but are surfaced instead of silently swallowed.
  React.useEffect(() => {
    if (!isOpen || !workspaceId) return;
    let cancelled = false;
    void createTicketOptionsAction({ workspaceId, projectKey: key || null })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        setOptions(result.data);
        setKey((current) => {
          if (current && result.data.projects.some((project) => project.key === current)) return current;
          return projectKey ?? result.data.projects[0]?.key ?? current;
        });
      })
      .catch(() => {
        if (!cancelled) toast.error(terr("unexpected"));
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceId, key, projectKey, setKey, terr]);
  return options;
}
