"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { ActionResult } from "@/lib/action-result";
import { INPUT_LIMITS } from "@/lib/ai/constants";

type Props = {
  currentText: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInsert: (text: string) => void;
  onReplace: (text: string) => void;
  /** Runs the AI action; the dialog owns the instruction, preview and confirmation. */
  request: (input: { currentText: string; instruction: string }) => Promise<ActionResult<{ text: string }>>;
  labels?: { title?: string; description?: string; generate?: string };
};

/** Shared AI dialog: generate, preview, then insert or replace. Never saves by itself. */
export function AiAssistDialog({ currentText, open, onOpenChange, onInsert, onReplace, request, labels }: Props) {
  const t = useTranslations("ai");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [instruction, setInstruction] = React.useState("");
  const [draft, setDraft] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [confirmReplace, setConfirmReplace] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setInstruction("");
    setDraft(null);
    setError(null);
    setConfirmReplace(false);
  }, [open]);

  const generate = async () => {
    setPending(true);
    setError(null);
    const result = await request({ currentText, instruction: instruction.trim() });
    setPending(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setDraft(result.data.text);
  };

  const language = locale === "ja" ? tc("languages.ja") : tc("languages.en");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels?.title ?? t("draft.button")}</DialogTitle>
          <DialogDescription>{labels?.description ?? t("draft.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ai-instruction">{t("draft.instruction")}</Label>
            <Input
              id="ai-instruction"
              value={instruction}
              maxLength={INPUT_LIMITS.instruction}
              placeholder={t("draft.instructionPlaceholder")}
              onChange={(event) => setInstruction(event.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("draft.outputLanguage", { language })}</p>
          {pending ? (
            <p aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> {t("draft.generating")}
            </p>
          ) : draft ? (
            <div className="max-h-64 overflow-y-auto rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap">{draft}</div>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          {confirmReplace ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p className="text-sm font-medium">{t("draft.replaceTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("draft.replaceDescription")}</p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmReplace(false)}>
                  {t("draft.discard")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (draft) onReplace(draft);
                    onOpenChange(false);
                  }}
                >
                  {t("draft.replace")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          {draft ? (
            <>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                {t("draft.discard")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  onInsert(draft);
                  onOpenChange(false);
                }}
              >
                {t("draft.insertBelow")}
              </Button>
              <Button type="button" onClick={() => setConfirmReplace(true)}>
                {t("draft.replace")}
              </Button>
            </>
          ) : (
            <Button type="button" onClick={() => void generate()} disabled={pending}>
              {pending ? t("draft.generating") : (labels?.generate ?? t("draft.generate"))}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
