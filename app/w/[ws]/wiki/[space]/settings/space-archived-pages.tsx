"use client";

import { Archive, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { restorePageAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "./settings-section";
import type { ArchivedPageSummary } from "./space-settings-shared";

type SpaceArchivedPagesProps = {
  workspaceId: string;
  spaceKey: string;
  archivedPages: ArchivedPageSummary[];
  canManage: boolean;
};

export function SpaceArchivedPages(props: SpaceArchivedPagesProps) {
  const { workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const terr = useTranslations("errors");
  const [busyPageId, setBusyPageId] = React.useState<string | null>(null);

  const restorePage = async (pageId: string, title: string) => {
    setBusyPageId(pageId);
    try {
      const result = await restorePageAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("restoredPage", { title }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusyPageId(null);
    }
  };

  return (
    <SettingsSection id="settings-archived" title={t("archivedPages")} flush={props.archivedPages.length > 0}>
      {props.archivedPages.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {props.archivedPages.map((page) => (
            <li key={page.id} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
              <Archive className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={!canManage || busyPageId !== null}
                onClick={() => void restorePage(page.id, page.title)}
              >
                <RotateCcw className="size-4" /> {t("restore")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noArchivedPages")}</p>
      )}
    </SettingsSection>
  );
}
