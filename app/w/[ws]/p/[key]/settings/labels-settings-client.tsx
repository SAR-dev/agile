"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { createLabelAction, deleteLabelAction, renameLabelAction } from "@/app/actions/projects";
import { Section } from "@/components/system/section";
import { LabelChip, LabelColorPicker } from "@/components/tickets/label-color-picker";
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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DEFAULT_LABEL_COLOR, type LabelColor, resolveLabelColor } from "@/lib/projects/constants";
import { useUnsavedGuard } from "./use-unsaved-guard";

type ProjectLabelView = { id: string; name: string; color?: string };

type Props = {
  workspaceId: string;
  projectKey: string;
  labels: ProjectLabelView[];
  canManageLabels: boolean;
};

/** Labels tab: add, rename, recolor and delete the project's labels. */
export function ProjectLabelsClient({ workspaceId, projectKey, labels: initialLabels, canManageLabels }: Props) {
  const t = useTranslations("projectSettings");
  const [labels, setLabels] = useState<ProjectLabelView[]>(initialLabels);
  const [newLabel, setNewLabel] = useState("");
  const [labelDialogOpen, setLabelDialogOpen] = useState(false);
  const [newLabelColor, setNewLabelColor] = useState<LabelColor>(DEFAULT_LABEL_COLOR);
  const [pending, setPending] = useState(false);

  const addLabel = async () => {
    const value = newLabel.trim();
    if (!value || pending) return;
    setPending(true);
    try {
      const result = await createLabelAction({ workspaceId, projectKey, name: value, color: newLabelColor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      savedLabelNamesRef.current.set(result.data.id, result.data.name);
      setLabels((prev) => [...prev, { id: result.data.id, name: result.data.name, color: result.data.color }]);
      setNewLabel("");
      setLabelDialogOpen(false);
      toast.success(t("labelAdded", { name: value }));
    } finally {
      setPending(false);
    }
  };
  // Last server-confirmed name per label; the rename input mutates local
  // state per keystroke, so failures restore from this snapshot.
  const savedLabelNamesRef = useRef(new Map(labels.map((label) => [label.id, label.name])));
  const [deletingLabel, setDeletingLabel] = useState<{ id: string; name: string } | null>(null);
  useUnsavedGuard(labels.some((label) => label.name !== savedLabelNamesRef.current.get(label.id)));

  const renameLabel = async (id: string, value: string, color?: LabelColor) => {
    if (pending) return;
    const previousName = savedLabelNamesRef.current.get(id) ?? value;
    setPending(true);
    try {
      const result = await renameLabelAction({
        workspaceId,
        projectKey,
        labelId: id,
        name: value,
        ...(color ? { color } : {}),
      });
      if (!result.ok) {
        setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: previousName } : label)));
        toast.error(result.error.message);
        return;
      }
      savedLabelNamesRef.current.set(id, value);
      setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: value, ...(color ? { color } : {}) } : label)));
      toast.success(t("labelRenamed"));
    } finally {
      setPending(false);
    }
  };
  const deleteLabel = async (id: string) => {
    if (pending) return;
    setPending(true);
    try {
      const result = await deleteLabelAction({ workspaceId, projectKey, labelId: id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingLabel(null);
      setLabels((prev) => prev.filter((label) => label.id !== id));
      toast.success(t("labelDeleted"));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <fieldset disabled={pending || !canManageLabels} className="m-0 min-w-0 border-0 p-0">
        <Section
          className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
          titleClassName="text-base font-semibold"
          title={t("labels")}
          description={t("labelsDescription")}
        >
          <div className="flex justify-end">
            <Dialog open={labelDialogOpen} onOpenChange={setLabelDialogOpen}>
              <DialogTrigger asChild>
                <Button type="button" variant="secondary" size="sm">
                  <Plus className="size-4" /> {t("add")}
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>{t("newLabelAria")}</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3">
                  <Input
                    aria-label={t("newLabelAria")}
                    placeholder={t("newLabelPlaceholder")}
                    value={newLabel}
                    autoFocus
                    onChange={(event) => setNewLabel(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing && newLabel.trim()) void addLabel();
                    }}
                  />
                  <LabelColorPicker value={newLabelColor} onChange={setNewLabelColor} id="new-label-color" />
                </div>
                <DialogFooter>
                  <Button type="button" onClick={() => void addLabel()} disabled={!newLabel.trim() || pending}>
                    {t("add")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {labels.map((label) => (
              <li key={label.id} className="flex items-center gap-2 p-2">
                <Input
                  aria-label={t("renameLabelAria", { name: label.name })}
                  value={label.name}
                  onChange={(event) =>
                    setLabels((prev) => prev.map((item) => (item.id === label.id ? { ...item, name: event.target.value } : item)))
                  }
                  className="max-w-xs"
                />
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" aria-label={t("renameLabelAria", { name: label.name })}>
                      <LabelChip label={label.name} color={resolveLabelColor(label.color)} />
                      <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end">
                    <LabelColorPicker
                      value={resolveLabelColor(label.color)}
                      onChange={(color) => void renameLabel(label.id, label.name, color)}
                      id={`label-color-${label.id}`}
                    />
                  </PopoverContent>
                </Popover>
                <Button type="button" variant="secondary" size="sm" onClick={() => renameLabel(label.id, label.name)}>
                  {t("rename")}
                </Button>
                <div className="flex-1" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("deleteLabelAria", { name: label.name })}
                  onClick={() => setDeletingLabel(label)}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      </fieldset>
      <AlertDialog
        open={deletingLabel !== null}
        onOpenChange={(open) => {
          if (!open && pending) return;
          if (!open) setDeletingLabel(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteLabelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteLabelBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingLabel) void deleteLabel(deletingLabel.id);
              }}
            >
              {t("deleteLabel")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
