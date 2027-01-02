"use client";

import { useTranslations } from "next-intl";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";

/** A workspace template as offered by the edit page (see PageEditorClientProps). */
export type PageTemplate = {
  id: string;
  name: string;
  description: string | null;
  icon?: WikiTemplate["icon"];
  contentJson: Record<string, unknown> | null;
};

type InsertTemplateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PageTemplate[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onInsert: () => void;
};

export function InsertTemplateDialog({ open, onOpenChange, templates, selectedId, onSelect, onInsert }: InsertTemplateDialogProps) {
  const t = useTranslations("wikiPage");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("insertTemplate")}</DialogTitle>
          </DialogHeader>
          <TemplatePicker
            templates={templates.map((template) => ({
              id: template.id,
              title: template.name,
              description: template.description ?? "",
              icon: template.icon,
            }))}
            selectedId={selectedId ?? undefined}
            onSelect={(id) => onSelect(id === "blank" ? null : id)}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={!selectedId} onClick={onInsert}>
              {t("insert")}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type SaveTemplateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  description: string;
  onDescriptionChange: (description: string) => void;
  saving: boolean;
  onSave: () => void;
};

export function SaveTemplateDialog({
  open,
  onOpenChange,
  name,
  onNameChange,
  description,
  onDescriptionChange,
  saving,
  onSave,
}: SaveTemplateDialogProps) {
  const t = useTranslations("wikiPage");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && saving) return;
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{t("saveAsTemplate")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="save-template-name">{t("templateName")}</Label>
            <Input
              id="save-template-name"
              value={name}
              maxLength={120}
              disabled={saving}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="save-template-description">{t("templateDescription")}</Label>
            <Input
              id="save-template-description"
              value={description}
              maxLength={500}
              disabled={saving}
              onChange={(event) => onDescriptionChange(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {t("saveAsTemplate")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type PublishDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The version being published (current version + 1). */
  nextVersion: number;
  message: string;
  onMessageChange: (message: string) => void;
  publishing: boolean;
  onPublish: () => void;
};

export function PublishDialog({ open, onOpenChange, nextVersion, message, onMessageChange, publishing, onPublish }: PublishDialogProps) {
  const t = useTranslations("wikiPage");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && publishing) return;
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("publishVersion", { version: nextVersion })}</DialogTitle>
            <DialogDescription>{t("publishDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="version-message">{t("versionMessage")}</Label>
            <Textarea
              id="version-message"
              placeholder={t("versionMessagePlaceholder")}
              value={message}
              disabled={publishing}
              onChange={(event) => onMessageChange(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={publishing} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={publishing} onClick={onPublish}>
              {publishing ? t("publishing") : t("publish")}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type EditorConfirmDialogsProps = {
  closeOpen: boolean;
  onCloseOpenChange: (open: boolean) => void;
  onCloseAnyway: () => void;
  discardOpen: boolean;
  onDiscardOpenChange: (open: boolean) => void;
  onDiscard: () => void;
  discarding: boolean;
};

/** The "close with unsaved changes" and "discard draft" confirmations. */
export function EditorConfirmDialogs({
  closeOpen,
  onCloseOpenChange,
  onCloseAnyway,
  discardOpen,
  onDiscardOpenChange,
  onDiscard,
  discarding,
}: EditorConfirmDialogsProps) {
  const t = useTranslations("wikiPage");
  return (
    <>
      <AlertDialog
        open={closeOpen}
        onOpenChange={(open) => {
          if (!open && discarding) return;
          onCloseOpenChange(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("closeUnsavedTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("closeUnsavedBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={discarding}
              onClick={(event) => {
                event.preventDefault();
                onCloseAnyway();
              }}
            >
              {t("closeAnyway")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={discardOpen}
        onOpenChange={(open) => {
          if (!open && discarding) return;
          onDiscardOpenChange(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={discarding}
              aria-busy={discarding || undefined}
              onClick={(event) => {
                event.preventDefault();
                onDiscard();
              }}
            >
              {t("discardDraft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
