"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction } from "@/app/actions/wiki-comments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import type { useWikiPageContent } from "./use-wiki-page-content";

type Content = ReturnType<typeof useWikiPageContent>;

/** The "comment on selection" dialog: posts a comment anchored to the selected text. */
export function AnchorCommentDialog({
  workspaceId,
  spaceKey,
  pageId,
  anchor,
  setAnchor,
  open,
  setOpen,
  draft,
  setDraft,
}: {
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  anchor: Content["anchor"];
  setAnchor: Content["setAnchor"];
  open: boolean;
  setOpen: Content["setAnchorOpen"];
  draft: string;
  setDraft: Content["setAnchorDraft"];
}) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ti = useTranslations("tickets");
  const terr = useTranslations("errors");
  const [posting, setPosting] = React.useState(false);

  const addAnchoredComment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    const selected = anchor;
    if (!body || !selected) return;
    setPosting(true);
    void (async () => {
      const result = await addPageCommentAction({
        workspaceId,
        spaceKey,
        pageId,
        bodyText: body,
        anchor: { from: selected.from, to: selected.to, quote: selected.quote },
      });
      setPosting(false);
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setOpen(false);
      setAnchor(null);
      setDraft("");
      window.getSelection()?.removeAllRanges();
      toast.success(ti("commentAdded"));
      router.refresh();
    })();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && posting) return;
        setOpen(next);
        if (!next) setAnchor(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("commentOnSelection")}</DialogTitle>
          <DialogDescription>
            <span className="border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">“{anchor?.quote}”</span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={addAnchoredComment}>
          <Textarea
            aria-label={t("commentOnSelectedText")}
            placeholder={t("anchorPlaceholder")}
            value={draft}
            disabled={posting}
            onChange={(event) => setDraft(event.target.value)}
            autoFocus
          />
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={posting} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!draft.trim() || posting}>
              {posting ? t("posting") : ti("comment")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
