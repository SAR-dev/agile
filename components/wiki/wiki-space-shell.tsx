"use client";

import * as React from "react";
import { ShellPageTreeSlot } from "@/components/shell/workspace-shell";
import { SpaceTreeClient } from "@/components/wiki/space-tree-client";
import type { PageNavNode } from "@/lib/wiki/types";

type WikiSpaceShellProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName?: string;
  nodes: PageNavNode[];
  lazy: boolean;
  canEdit: boolean;
  children: React.ReactNode;
};

/** One page tree for every route of a wiki space (view, edit, history, settings, review), in the shell sidebar. */
export function WikiSpaceShell({ workspaceSlug, workspaceId, spaceKey, nodes, lazy, canEdit, children }: WikiSpaceShellProps) {
  const sidebarTree = React.useMemo(
    () => (
      <SpaceTreeClient
        workspaceSlug={workspaceSlug}
        workspaceId={workspaceId}
        spaceKey={spaceKey}
        nodes={nodes}
        lazy={lazy}
        canEdit={canEdit}
      />
    ),
    [workspaceSlug, workspaceId, spaceKey, nodes, lazy, canEdit],
  );

  return (
    <>
      <ShellPageTreeSlot spaceKey={spaceKey}>{sidebarTree}</ShellPageTreeSlot>
      {children}
    </>
  );
}
