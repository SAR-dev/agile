"use client";

import { PanelLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ShellPageTreeSlot } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SpaceTreeClient } from "@/components/wiki/space-tree-client";
import type { PageNavNode } from "@/lib/wiki/types";

type WikiSpaceShellProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  nodes: PageNavNode[];
  lazy: boolean;
  canEdit: boolean;
  children: React.ReactNode;
};

/**
 * One page tree for every route of a wiki space (view, edit, history, settings, review).
 * From `xl` it lives in the shell sidebar; below `xl`, where the sidebar is an icon strip or
 * a dropdown, a "Pages" button opens the same tree as a drawer (focus trap, Escape closes,
 * focus returns to the button, and it closes on navigation).
 */
export function WikiSpaceShell({ workspaceSlug, workspaceId, spaceKey, spaceName, nodes, lazy, canEdit, children }: WikiSpaceShellProps) {
  const t = useTranslations("wiki");
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const wasOpen = React.useRef(false);

  // Any navigation (a breadcrumb, the back button, a link in the page) closes the drawer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: closing is the reaction to `pathname` changing.
  React.useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // There is no SheetTrigger (the button is outside the Sheet), so Radix does not restore
  // focus on close; send it back to the button after the drawer unmounts.
  React.useEffect(() => {
    if (wasOpen.current && !drawerOpen) triggerRef.current?.focus();
    wasOpen.current = drawerOpen;
  }, [drawerOpen]);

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
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 lg:hidden">
        <Button
          ref={triggerRef}
          variant="secondary"
          size="sm"
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <PanelLeft className="size-4" /> {t("pagesButton")}
        </Button>
        <span className="min-w-0 truncate text-sm text-muted-foreground">{spaceName}</span>
      </div>
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="sm:max-w-[360px]">
          <SheetHeader>
            <SheetTitle>{t("pagesHeading")}</SheetTitle>
            <SheetDescription className="sr-only">{t("pagesDrawerDescription", { space: spaceName })}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            <SpaceTreeClient
              workspaceSlug={workspaceSlug}
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              nodes={nodes}
              lazy={lazy}
              canEdit={canEdit}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </SheetContent>
      </Sheet>
      {children}
    </>
  );
}
