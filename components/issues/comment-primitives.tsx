"use client";

import type { LucideIcon } from "lucide-react";
import { SmilePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import * as Dialog from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const CHIP =
  "inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30";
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
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={danger ? "text-destructive" : undefined}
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
  const t = useTranslations("issues");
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
export function ReactionChip({
  reaction,
  onReact,
  disabled,
}: {
  reaction: { emoji: string; count: number; reacted?: boolean };
  onReact: (emoji: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("issues");
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={disabled || undefined}
      aria-label={t("reactAria", { emoji: reaction.emoji, count: reaction.count })}
      aria-pressed={reaction.reacted}
      onClick={() => onReact(reaction.emoji)}
      className={cn(CHIP, reaction.reacted && "border-primary/30 bg-primary-subtle text-primary-strong")}
    >
      <span aria-hidden="true">{reaction.emoji}</span> {reaction.count}
    </button>
  );
}

/** Horizontal emoji grid for adding a reaction: pops open beside the comment
 * toolbar instead of stacking one emoji per row like a menu (the mobile bug). */
export function ReactionEmojiPicker({
  emojis,
  disabled,
  onReact,
}: {
  emojis: readonly string[];
  disabled?: boolean;
  onReact: (emoji: string) => void;
}) {
  const t = useTranslations("issues");
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("reactToComment")} disabled={disabled}>
          <SmilePlus className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-1.5">
        <div className="flex max-w-60 flex-wrap gap-1">
          {emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={disabled}
              aria-label={t("reactWithEmoji", { emoji })}
              className="flex size-10 items-center justify-center rounded-md text-xl outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
              onClick={() => {
                setOpen(false);
                onReact(emoji);
              }}
            >
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
