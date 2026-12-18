"use client";

import { Archive, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { restorePageAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { type ArchivedPageSummary, SECTION_TITLE } from "./space-settings-shared";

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
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>{t("archivedPages")}</h2>
      {props.archivedPages.length ? (
        <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
          {props.archivedPages.map((page) => (
            <li key={page.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
              <Archive className="size-4 text-muted-foreground" />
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
        <EmptyState title={t("noArchivedPages")} />
      )}
    </section>
  );
}
