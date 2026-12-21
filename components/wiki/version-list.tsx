"use client";

import { History, RotateCcw, Split } from "lucide-react";
import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type PageVersion = {
  id: string;
  label: string;
  savedAt: string;
  author: string;
  /** Real user id when available (mock data reuses the name). */
  authorId?: string;
  authorAvatarUrl?: string | null;
  summary?: string;
  current?: boolean;
};

type VersionListProps = {
  versions: PageVersion[];
  onRestore?: (id: string) => void;
  onCompare?: (id: string) => void;
  /** The version currently compared with the latest; its row is highlighted. */
  selectedId?: string;
  /** Hide the small caption when the page already has a "Version history" title. */
  showCaption?: boolean;
  className?: string;
};

export function VersionList({ versions, onRestore, onCompare, selectedId, showCaption = true, className }: VersionListProps) {
  const t = useTranslations("wiki");
  return (
    <div data-slot="version-list" className={cn("flex flex-col gap-2", className)}>
      {showCaption ? (
        <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          <History className="size-4" /> {t("versionHistory")}
        </p>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("version")}</TableHead>
            <TableHead className="max-sm:hidden">{t("savedAt")}</TableHead>
            <TableHead>{t("author")}</TableHead>
            <TableHead>{t("actionsColumn")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {versions.map((version) => (
            <TableRow
              key={version.id}
              data-selected={version.id === selectedId || undefined}
              className={cn(version.id === selectedId && "bg-primary-subtle/50")}
            >
              <TableCell>
                <span className="flex items-center gap-2 font-medium">
                  {version.label}
                  {version.current ? <Lozenge>{t("current")}</Lozenge> : null}
                </span>
                {version.summary ? <span className="block text-xs text-muted-foreground">{version.summary}</span> : null}
                <span className="block text-xs text-muted-foreground sm:hidden">{version.savedAt}</span>
              </TableCell>
              <TableCell className="text-muted-foreground max-sm:hidden">{version.savedAt}</TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  <PersonLink id={version.authorId ?? undefined} className="inline-flex min-w-0 items-center gap-2">
                    <UserAvatar
                      id={version.authorId ?? version.author}
                      name={version.author}
                      src={version.authorAvatarUrl}
                      className="size-5"
                    />
                    {version.author}
                  </PersonLink>
                </span>
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("compareAria", { label: version.label })}
                    title={t("compareAria", { label: version.label })}
                    onClick={() => onCompare?.(version.id)}
                  >
                    <Split className="size-4" />
                  </Button>
                  {!version.current ? (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("restoreAria", { label: version.label })}
                      title={t("restoreAria", { label: version.label })}
                      onClick={() => onRestore?.(version.id)}
                    >
                      <RotateCcw className="size-4" />
                    </Button>
                  ) : null}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
