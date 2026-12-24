"use client";

import { Bookmark, BookmarkCheck, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type SavedView = {
  id: string;
  name: string;
  isDefault?: boolean;
  /** A9: only the view's creator may delete it; undefined keeps the demo behaviour. */
  mine?: boolean;
};

type SavedViewMenuProps = {
  views?: SavedView[];
  activeId?: string;
  onSelect?: (id: string) => void;
  onSaveCurrent?: () => void;
  onRename?: (id: string) => void;
  onSetDefault?: (id: string) => void;
  onDelete?: (id: string) => void;
  disabled?: boolean;
  className?: string;
};

/** Save, rename, default and delete saved views (Wave 0). Only wired actions render. */
function SavedViewMenu({
  views = [],
  activeId,
  onSelect,
  onSaveCurrent,
  onRename,
  onSetDefault,
  onDelete,
  disabled,
  className,
}: SavedViewMenuProps) {
  const t = useTranslations("sharedUi.savedView");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" size="sm" disabled={disabled} className={className}>
          <Bookmark className="size-4" /> {t("trigger")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {onSaveCurrent ? (
          <>
            <DropdownMenuItem disabled={disabled} onSelect={onSaveCurrent}>
              <Plus className="size-4" /> {t("saveCurrent")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuLabel>{t("trigger")}</DropdownMenuLabel>
        {views.length === 0 ? (
          <p className={cn("px-2 py-1.5 text-sm text-muted-foreground")}>{t("empty")}</p>
        ) : (
          views.map((view) => (
            <div key={view.id} className="group flex items-center">
              <DropdownMenuItem
                disabled={disabled}
                className="flex-1"
                aria-current={view.id === activeId}
                onSelect={() => onSelect?.(view.id)}
              >
                <BookmarkCheck className={cn("size-4", view.id === activeId ? "text-primary-strong" : "invisible")} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{view.name}</span>
                {view.isDefault ? <Lozenge>{t("defaultBadge")}</Lozenge> : null}
              </DropdownMenuItem>
              {onSetDefault && !view.isDefault ? (
                <DropdownMenuItem
                  disabled={disabled}
                  aria-label={`${t("setDefault")}: ${view.name}`}
                  onSelect={() => onSetDefault(view.id)}
                  className="shrink-0 px-1.5"
                >
                  <Star className="size-4" />
                </DropdownMenuItem>
              ) : null}
              {onRename ? (
                <DropdownMenuItem
                  disabled={disabled}
                  aria-label={`${t("rename")}: ${view.name}`}
                  onSelect={() => onRename(view.id)}
                  className="shrink-0 px-1.5"
                >
                  <Pencil className="size-4" />
                </DropdownMenuItem>
              ) : null}
              {onDelete && view.mine !== false ? (
                <DropdownMenuItem
                  disabled={disabled}
                  variant="destructive"
                  aria-label={`${t("delete")}: ${view.name}`}
                  onSelect={() => onDelete(view.id)}
                  className="shrink-0 px-1.5"
                >
                  <Trash2 className="size-4" />
                </DropdownMenuItem>
              ) : null}
            </div>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type { SavedViewMenuProps };
export { SavedViewMenu };
