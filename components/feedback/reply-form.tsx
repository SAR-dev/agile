"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createFeedbackReplyAction } from "@/app/actions/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { FEEDBACK_BODY_MAX } from "@/lib/feedback/schemas";
import { PhotoPicker } from "./photo-picker";
import { type PhotoLimits, usePhotoUploads } from "./use-photo-uploads";

export function ReplyForm({ postId, limits }: { postId: string; limits: PhotoLimits }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  const uploads = usePhotoUploads(limits);
  const [body, setBody] = React.useState("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(() => createFeedbackReplyAction({ postId, body, photoIds: uploads.ids }), {
      success: t("replied"),
      fieldIds: { body: "feedback-reply" },
      onSuccess: () => {
        uploads.release();
        setBody("");
        router.refresh();
      },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t border-border p-4 sm:p-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="feedback-reply" className="text-xs font-medium">
          {t("replyLabel")}
        </Label>
        <Textarea
          id="feedback-reply"
          value={body}
          required
          rows={3}
          maxLength={FEEDBACK_BODY_MAX}
          disabled={pending}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
      <PhotoPicker uploads={uploads} limits={limits} disabled={pending} />
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || uploads.uploading || !body.trim()}>
          {t("submitReply")}
        </Button>
      </div>
    </form>
  );
}
