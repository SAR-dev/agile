"use client";

import type * as React from "react";
import { ProjectChatProvider, type ProjectChatUser } from "./project-chat-provider";

type Props = {
  workspaceId: string;
  workspaceSlug: string;
  projectKey: string | null;
  projectId: string | null;
  locale: "en" | "ja";
  user?: ProjectChatUser;
  /** The name the project gave its chat; null for the default. */
  assistantName?: string | null;
  pdfUploads?: boolean;
  imageUploads?: boolean;
  children: React.ReactNode;
};

export function ProjectChatLayout({
  workspaceId,
  workspaceSlug,
  projectKey,
  projectId,
  locale,
  user,
  assistantName,
  pdfUploads,
  imageUploads,
  children,
}: Props) {
  return (
    <ProjectChatProvider
      key={projectId ?? "none"}
      workspaceId={workspaceId}
      workspaceSlug={workspaceSlug}
      projectKey={projectKey}
      projectId={projectId}
      locale={locale}
      user={user}
      assistantName={assistantName}
      pdfUploads={pdfUploads}
      imageUploads={imageUploads}
    >
      {children}
    </ProjectChatProvider>
  );
}
