"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createFeedbackPostAction } from "@/app/actions/feedback";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { FEEDBACK_BODY_MAX, FEEDBACK_KINDS, FEEDBACK_TITLE_MAX } from "@/lib/feedback/schemas";
import { PhotoPicker } from "./photo-picker";
import { type PhotoLimits, usePhotoUploads } from "./use-photo-uploads";

/** The list page header with its "New post" button and the form it opens. */
export function NewPost({ title, meta, limits }: { title: string; meta: string; limits: PhotoLimits }) {
  const t = useTranslations("feedback");
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <PageHeader
        title={title}
        meta={meta}
        actions={
          <Button type="button" onClick={() => setOpen(true)}>
            <Plus className="size-4" />
            {t("newPost")}
          </Button>
        }
      />
      {open ? <NewPostForm limits={limits} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NewPostForm({ limits, onClose }: { limits: PhotoLimits; onClose: () => void }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  const uploads = usePhotoUploads(limits);
  const [kind, setKind] = React.useState<(typeof FEEDBACK_KINDS)[number]>("bug");
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(() => createFeedbackPostAction({ kind, title, body, photoIds: uploads.ids }), {
      success: t("posted"),
      fieldIds: { title: "feedback-title", body: "feedback-body" },
      onSuccess: ({ id }) => {
        uploads.release();
        router.push(`/feedback/${id}`);
      },
    });
  };

  const close = () => {
    if (pending) return;
    uploads.cancel();
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        showClose={false}
        className="max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:max-w-xl"
      >
        <form onSubmit={submit} aria-label={t("newPost")} className="flex flex-col gap-4">
          <DialogTitle>{t("newPost")}</DialogTitle>
          <DialogDescription>{t("privacyNotice")}</DialogDescription>
          <ToggleGroup
            type="single"
            value={kind}
            disabled={pending}
            aria-label={t("kindLabel")}
            className="grid grid-cols-2 gap-2"
            onValueChange={(value) => {
              if (value) setKind(value as typeof kind);
            }}
          >
            {FEEDBACK_KINDS.map((option) => (
              <ToggleGroupItem key={option} value={option} className="h-11 border border-border sm:h-9">
                {t(`kind.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="feedback-title" className="text-xs font-medium">
              {t("titleLabel")}
            </Label>
            <Input
              id="feedback-title"
              value={title}
              required
              autoFocus
              maxLength={FEEDBACK_TITLE_MAX}
              disabled={pending}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="feedback-body" className="text-xs font-medium">
              {t("bodyLabel")}
            </Label>
            <Textarea
              id="feedback-body"
              value={body}
              required
              rows={5}
              maxLength={FEEDBACK_BODY_MAX}
              disabled={pending}
              aria-describedby="feedback-body-hint"
              onChange={(event) => setBody(event.target.value)}
            />
            <p id="feedback-body-hint" className="text-xs text-muted-foreground">
              {t("bodyHint")}
            </p>
          </div>
          <PhotoPicker uploads={uploads} limits={limits} disabled={pending} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={pending} onClick={close}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={pending || uploads.uploading || !title.trim() || !body.trim()}>
              {t("submitPost")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
