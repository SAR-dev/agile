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
      pdfUploads={pdfUploads}
      imageUploads={imageUploads}
    >
      {children}
    </ProjectChatProvider>
  );
}
