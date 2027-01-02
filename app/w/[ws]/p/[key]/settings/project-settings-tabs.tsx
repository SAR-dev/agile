"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useHasUnsavedWork } from "@/lib/navigation/leave-guard";
import { cn } from "@/lib/utils";
import { UNSAVED_LEAVE_EVENT } from "./use-unsaved-guard";

export type ProjectSettingsTab = {
  id: string;
  label: string;
};

type PendingLeave = { proceed: () => void };

/**
 * URL tab bar for project settings (`?tab=`): same underline look as `Tabs`, but
 * links, so a tab survives reload and Back. While a form is dirty, switching
 * tabs asks first; palette/shortcut navigation arrives via the leave guard.
 */
export function ProjectSettingsTabs({
  workspaceSlug,
  projectKey,
  active,
  tabs,
  children,
}: {
  workspaceSlug: string;
  projectKey: string;
  active: string;
  tabs: ProjectSettingsTab[];
  children: React.ReactNode;
}) {
  const t = useTranslations("projectSettings");
  const router = useRouter();
  const hasUnsaved = useHasUnsavedWork();
  const [pending, setPending] = React.useState<PendingLeave | null>(null);

  React.useEffect(() => {
    const onLeave = (event: Event) => {
      const { proceed } = (event as CustomEvent<{ proceed: () => void }>).detail;
      setPending({ proceed });
    };
    window.addEventListener(UNSAVED_LEAVE_EVENT, onLeave);
    return () => window.removeEventListener(UNSAVED_LEAVE_EVENT, onLeave);
  }, []);

  const hrefFor = (id: string) =>
    id === "general" ? `/w/${workspaceSlug}/p/${projectKey}/settings` : `/w/${workspaceSlug}/p/${projectKey}/settings?tab=${id}`;

  return (
    <div className="flex flex-col gap-4">
      {/* The rule is an inset shadow, not a border: a tab pulled over a border with a negative margin
          overflows this scroll container by 1px and draws a vertical scrollbar at its right edge. */}
      <nav
        aria-label={t("tabsLabel")}
        className="flex h-8 shrink-0 gap-4 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)]"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={hrefFor(tab.id)}
            aria-current={tab.id === active ? "page" : undefined}
            onClick={(event) => {
              if (!hasUnsaved || tab.id === active) return;
              event.preventDefault();
              const href = hrefFor(tab.id);
              setPending({ proceed: () => router.push(href) });
            }}
            className={cn(
              "flex h-8 shrink-0 items-center border-b-2 border-transparent px-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30",
              tab.id === active && "border-primary text-foreground",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {children}

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("unsavedChangesTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("unsavedChangesBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                const proceed = pending?.proceed;
                setPending(null);
                proceed?.();
              }}
            >
              {t("leaveTab")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
