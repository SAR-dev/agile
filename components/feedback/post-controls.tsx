"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { deleteFeedbackPostAction, deleteFeedbackReplyAction, setFeedbackStatusAction } from "@/app/actions/feedback";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { FEEDBACK_STATUSES } from "@/lib/feedback/schemas";

/** System admins only; the server checks again. */
export function StatusSelect({ postId, status }: { postId: string; status: (typeof FEEDBACK_STATUSES)[number] }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  return (
    <Select
      value={status}
      disabled={pending}
      onValueChange={(value) =>
        void run(() => setFeedbackStatusAction({ postId, status: value }), {
          success: t("statusUpdated"),
          onSuccess: () => router.refresh(),
        })
      }
    >
      <SelectTrigger aria-label={t("statusLabel")} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FEEDBACK_STATUSES.map((option) => (
          <SelectItem key={option} value={option}>
            {t(`status.${option}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function DeleteButton({ target }: { target: { postId: string } | { replyId: string } }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  const isPost = "postId" in target;

  const remove = () =>
    void run(() => ("postId" in target ? deleteFeedbackPostAction(target) : deleteFeedbackReplyAction(target)), {
      success: isPost ? t("postDeleted") : t("replyDeleted"),
      onSuccess: () => {
        if (isPost) router.push("/feedback");
        router.refresh();
      },
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={pending} aria-label={isPost ? t("deletePost") : t("deleteReply")}>
          <Trash2 className="size-4" />
          {t("delete")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isPost ? t("deletePostTitle") : t("deleteReplyTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{isPost ? t("deletePostBody") : t("deleteReplyBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={remove}>{t("delete")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
