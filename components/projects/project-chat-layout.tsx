"use client";

import type * as React from "react";
import { ProjectChatProvider } from "./project-chat-provider";

type Props = {
  workspaceId: string;
  projectKey: string;
  projectId: string;
  userId?: string;
  locale: "en" | "ja";
  children: React.ReactNode;
};

export function ProjectChatLayout({ workspaceId, projectKey, projectId, userId, locale, children }: Props) {
  return (
    <ProjectChatProvider
      key={projectId}
      workspaceId={workspaceId}
      projectKey={projectKey}
      projectId={projectId}
      userId={userId}
      locale={locale}
    >
      {children}
    </ProjectChatProvider>
  );
}
