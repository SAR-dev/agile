"use client";

import type * as React from "react";
import { ProjectChatProvider } from "./project-chat-provider";

type Props = {
  workspaceId: string;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
  children: React.ReactNode;
};

export function ProjectChatLayout({ workspaceId, projectKey, projectId, locale, children }: Props) {
  return (
    <ProjectChatProvider workspaceId={workspaceId} projectKey={projectKey} projectId={projectId} locale={locale}>
      {children}
    </ProjectChatProvider>
  );
}
