"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { requestProjectAccessAction } from "@/app/actions/projects";
import { NoAccessPage } from "@/components/system/no-access-page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Restricted-project gate (E10): explains the project is restricted and lets a member ask its leads for access. */
export function AccessRequestClient({
  workspaceId,
  projectKey,
  projectName,
  homeHref,
  pending,
}: {
  workspaceId: string;
  projectKey: string;
  projectName: string;
  homeHref: string;
  pending: boolean;
}) {
  const t = useTranslations("projects");
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    setBusy(true);
    const result = await requestProjectAccessAction({
      workspaceId,
      key: projectKey,
      message: message.trim() ? message.trim() : null,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setOpen(false);
    toast.success(t("accessRequested"));
    router.refresh();
  };

  return (
    <>
      <NoAccessPage
        title={t("accessRequestTitle", { project: projectName })}
        description={t("accessRequestDescription")}
        homeHref={homeHref}
        requestPending={pending}
        onRequestAccess={() => setOpen(true)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("accessRequestTitle", { project: projectName })}</DialogTitle>
            <DialogDescription>{t("accessRequestDialogHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="access-request-message">{t("accessRequestMessageLabel")}</Label>
            <Textarea
              id="access-request-message"
              rows={3}
              maxLength={500}
              placeholder={t("accessRequestMessagePlaceholder")}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submit()}>
              {t("sendAccessRequest")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
