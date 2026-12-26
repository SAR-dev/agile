"use client";

import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import * as Dialog from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DESTRUCTIVE = "bg-destructive text-destructive-foreground hover:bg-destructive/90";

/** Small shared building blocks for comment controls, kept here so every comment surface looks the same. */
export function InlineError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}
export function ToolButton({
  label,
  icon: Icon,
  onClick,
  danger,
  disabled,
  active,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Toggle state, e.g. the formatting row or a mark that is on at the caret. */
  active?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      className={cn("max-md:size-10", danger && "text-destructive", active && "bg-primary-subtle text-primary-strong")}
    >
      <Icon className="size-4" />
    </Button>
  );
}
export function SmallButton({
  label,
  onClick,
  primary,
  disabled,
}: {
  label: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button type="button" size="sm" variant={primary ? "default" : "ghost"} disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  );
}
export function DeleteConfirm({
  open,
  onOpenChange,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations("tickets");
  return (
    <Dialog.AlertDialog open={open} onOpenChange={onOpenChange}>
      <Dialog.AlertDialogContent>
        <Dialog.AlertDialogHeader>
          <Dialog.AlertDialogTitle>{t("deleteCommentTitle")}</Dialog.AlertDialogTitle>
          <Dialog.AlertDialogDescription>{t("deleteCommentBody")}</Dialog.AlertDialogDescription>
        </Dialog.AlertDialogHeader>
        <Dialog.AlertDialogFooter>
          <Dialog.AlertDialogCancel disabled={busy}>{t("cancel")}</Dialog.AlertDialogCancel>
          <Dialog.AlertDialogAction disabled={busy} onClick={onConfirm} className={DESTRUCTIVE}>
            {t("delete")}
          </Dialog.AlertDialogAction>
        </Dialog.AlertDialogFooter>
      </Dialog.AlertDialogContent>
    </Dialog.AlertDialog>
  );
}

export { CHIP, ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
