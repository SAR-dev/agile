"use client";

import type * as React from "react";
import { ProjectChatProvider, type ProjectChatUser } from "./project-chat-provider";

type Props = {
  workspaceId: string;
  workspaceSlug: string;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
  user?: ProjectChatUser;
  children: React.ReactNode;
};

export function ProjectChatLayout({ workspaceId, workspaceSlug, projectKey, projectId, locale, user, children }: Props) {
  return (
    <ProjectChatProvider
      key={projectId}
      workspaceId={workspaceId}
      workspaceSlug={workspaceSlug}
      projectKey={projectKey}
      projectId={projectId}
      locale={locale}
      user={user}
    >
      {children}
    </ProjectChatProvider>
  );
}
