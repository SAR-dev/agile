"use client";

import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionResult } from "@/lib/action-result";
import { useActionFeedback } from "@/lib/client/use-action-feedback";

type Role = "owner" | "member";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invite people by one or more comma-separated email addresses. The parent owns the request; the dialog closes only on success. */
export function InviteDialog({
  onInvite,
  triggerLabel = "Invite people",
}: {
  onInvite?: (emails: string[], role: Role) => unknown;
  triggerLabel?: string;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const { pending, run } = useActionFeedback();
  const [open, setOpen] = React.useState(false);
  const [emails, setEmails] = React.useState("");
  const [role, setRole] = React.useState<Role>("member");
  const [error, setError] = React.useState("");

  const parsed = emails
    .split(/[,\s;]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  const send = async () => {
    if (parsed.length === 0) {
      setError(t("enterAtLeastOneEmail"));
      return;
    }
    const invalid = parsed.find((email) => !EMAIL_PATTERN.test(email));
    if (invalid) {
      setError(t("invalidEmail", { email: invalid }));
      return;
    }
    setError("");
    await run(
      async (): Promise<ActionResult<unknown>> => {
        const outcome = await onInvite?.(parsed, role);
        if (outcome && typeof outcome === "object" && "ok" in outcome) return outcome as ActionResult<unknown>;
        if (outcome === false) return { ok: false, error: { code: "validation", message: t("invitationFailed") } };
        return { ok: true, data: null };
      },
      {
        success: t("invitationSentTo", { count: parsed.length }),
        onSuccess: () => {
          setEmails("");
          setOpen(false);
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button">
          <UserPlus className="size-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          className="grid gap-3"
        >
          <DialogHeader>
            <DialogTitle>{t("invitePeople")}</DialogTitle>
            <DialogDescription>{t("inviteDialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="invite-emails">{t("emailAddresses")}</Label>
              <Input
                id="invite-emails"
                type="text"
                disabled={pending}
                value={emails}
                onChange={(event) => {
                  setEmails(event.target.value);
                  setError("");
                }}
                placeholder={t("emailsPlaceholder")}
                aria-invalid={error ? true : undefined}
                aria-describedby="invite-error"
              />
              <p id="invite-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                {error}
              </p>
              <p className="text-xs text-muted-foreground">
                {parsed.length === 0 ? t("noAddressesYet") : t("addressesReady", { count: parsed.length })}
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-role">{t("role")}</Label>
              <Select value={role} disabled={pending} onValueChange={(value) => setRole(value === "owner" ? "owner" : "member")}>
                <SelectTrigger id="invite-role" aria-label={t("inviteRole")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">{e("workspaceRole.member")}</SelectItem>
                  <SelectItem value="owner">{e("workspaceRole.owner")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
              {t("sendInvitations")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
