"use client";

import { Bookmark, Share2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSubmitEnter } from "@/lib/client/enter-submit";

export type SavedFilter = { id: string; label: string };
/** A saved view (A10): the full URL param record to restore. */
export type StoredFilter = SavedFilter & { params: Record<string, string>; shared?: boolean; mine?: boolean };

type Props = {
  saved: SavedFilter[];
  /** The user's server-saved filters for this list (Phase 0: persisted per user+project). */
  stored?: StoredFilter[];
  /** The param record a new saved filter captures (chips plus query, unless the parent snapshots its own). */
  buildParams: () => Record<string, string>;
  /** Keeps the search box in step when a stored filter restores its `q`. */
  onQuerySync?: (query: string) => void;
  onApplySaved?: (id: string) => void;
  /** Restore a whole filter state (full param record). */
  onApplyFilterState?: (state: { params: Record<string, string> }) => void;
  /** Persist a newly saved filter; return false to keep the dialog open (parent keeps `stored` in sync). */
  onSaveStoredFilter?: (filter: StoredFilter) => unknown;
  /** Share/unshare an own saved filter with the workspace (Phase 5). */
  onToggleStoredShared?: (filter: StoredFilter, shared: boolean) => unknown;
  /** Delete an own saved filter. */
  onDeleteStored?: (filter: StoredFilter) => unknown;
};

const EMPTY_STORED: StoredFilter[] = [];

/** The Saved filters menu and the dialog that names a new one (A10). */
export function SavedFiltersMenu({
  saved,
  stored: initialStored = EMPTY_STORED,
  buildParams,
  onQuerySync,
  onApplySaved,
  onApplyFilterState,
  onSaveStoredFilter,
  onToggleStoredShared,
  onDeleteStored,
}: Props) {
  const t = useTranslations("tickets");
  const [stored, setStored] = React.useState<StoredFilter[]>(initialStored);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState("");
  const [saveShared, setSaveShared] = React.useState(false);
  const [savedMenuOpen, setSavedMenuOpen] = React.useState(false);
  const [savePending, setSavePending] = React.useState(false);
  const [busyFilterIds, setBusyFilterIds] = React.useState<ReadonlySet<string>>(new Set());
  const saveNameRef = React.useRef<HTMLInputElement>(null);

  // The parent owns the persisted list (server saved filters); mirror it locally so
  // optimistic saves show immediately and the confirmed list replaces them.
  React.useEffect(() => {
    setStored(initialStored);
  }, [initialStored]);

  const applyStored = (filter: StoredFilter) => {
    onQuerySync?.(filter.params.q ?? "");
    // Not onQueryChange: the parent's apply handler writes the full param
    // record (incl. q) to the URL; the debounced query writer would race it
    // with stale params.
    onApplyFilterState?.({ params: filter.params });
    // Stored rows are plain buttons (they carry share/delete actions), so the
    // menu does not close on its own — close it explicitly or the page stays inert.
    setSavedMenuOpen(false);
  };

  const runFilterAction = async (id: string, action: () => unknown) => {
    if (busyFilterIds.has(id)) return;
    setBusyFilterIds((prev) => new Set(prev).add(id));
    try {
      await action();
    } finally {
      setBusyFilterIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const saveCurrent = async () => {
    const label = saveName.trim();
    if (!label || savePending) return;
    const next: StoredFilter = {
      id: `stored:${Date.now().toString(36)}`,
      label,
      params: buildParams(),
      shared: saveShared,
      mine: true,
    };
    const previous = stored;
    const merged = [...stored.filter((item) => !(item.mine !== false && item.label === label)), next];
    setStored(merged);
    setSavePending(true);
    try {
      const saved = (await onSaveStoredFilter?.(next)) ?? true;
      if (saved === false) {
        // Restore the exact previous list, including any filter this save overwrote.
        setStored(previous);
        setTimeout(() => saveNameRef.current?.focus(), 0);
        return;
      }
      setSaveName("");
      setSaveShared(false);
      setSaveOpen(false);
      if (onSaveStoredFilter) toast.success(t("filterSavedToast"));
    } finally {
      setSavePending(false);
    }
  };

  return (
    <>
      <DropdownMenu open={savedMenuOpen} onOpenChange={setSavedMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            <Bookmark className="size-4" /> {t("filterSaved")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t("filterSavedFilters")}</DropdownMenuLabel>
          {saved.length === 0 && stored.length === 0 ? <DropdownMenuItem disabled>{t("filterNoSaved")}</DropdownMenuItem> : null}
          {saved.map((filter) => (
            <DropdownMenuItem key={filter.id} onSelect={() => onApplySaved?.(filter.id)}>
              {filter.label}
            </DropdownMenuItem>
          ))}
          {stored.map((filter) => (
            <div key={filter.id} className="flex items-center gap-1 px-2 py-1 text-sm">
              <button
                type="button"
                className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                onClick={() => applyStored(filter)}
              >
                {filter.label}
                {filter.shared ? <span className="ml-1.5 text-xs text-muted-foreground">({t("filterShared")})</span> : null}
              </button>
              {filter.mine !== false ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={busyFilterIds.has(filter.id) || filter.id.startsWith("stored:")}
                    aria-busy={busyFilterIds.has(filter.id) || undefined}
                    aria-label={filter.shared ? t("filterUnshare") : t("filterShare")}
                    title={filter.shared ? t("filterUnshare") : t("filterShare")}
                    onClick={() => void runFilterAction(filter.id, () => onToggleStoredShared?.(filter, !filter.shared))}
                  >
                    <Share2 className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={busyFilterIds.has(filter.id) || filter.id.startsWith("stored:")}
                    aria-busy={busyFilterIds.has(filter.id) || undefined}
                    aria-label={t("filterDeleteSaved")}
                    title={t("filterDeleteSaved")}
                    onClick={() => void runFilterAction(filter.id, () => onDeleteStored?.(filter))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </>
              ) : null}
            </div>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSaveOpen(true)}>{t("filterSaveCurrent")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          if (!open && savePending) return;
          setSaveOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("filterSaveTitle")}</DialogTitle>
            <DialogDescription>{t("filterSaveDescription")}</DialogDescription>
          </DialogHeader>
          <Label htmlFor="filter-save-shared" className="flex items-center gap-2 text-sm font-normal">
            <Checkbox
              id="filter-save-shared"
              disabled={savePending}
              checked={saveShared}
              onCheckedChange={(checked) => setSaveShared(checked === true)}
            />
            {t("filterShareWithWorkspace")}
          </Label>
          <Input
            ref={saveNameRef}
            aria-label={t("filterNameAria")}
            placeholder={t("filterNamePlaceholder")}
            value={saveName}
            disabled={savePending}
            onChange={(event) => setSaveName(event.target.value)}
            onKeyDown={(event) => {
              if (isSubmitEnter(event)) void saveCurrent();
            }}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={savePending} onClick={() => setSaveOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => void saveCurrent()}
              disabled={savePending || !saveName.trim()}
              aria-busy={savePending || undefined}
            >
              {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
