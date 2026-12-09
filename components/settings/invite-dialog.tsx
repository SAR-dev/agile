"use client";

import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Role = "owner" | "member";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invite people by one or more comma-separated email addresses. Prototype only: no request is made. */
export function InviteDialog({
  onInvite,
  triggerLabel = "Invite people",
}: {
  onInvite?: (emails: string[], role: Role) => void;
  triggerLabel?: string;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [open, setOpen] = React.useState(false);
  const [emails, setEmails] = React.useState("");
  const [role, setRole] = React.useState<Role>("member");
  const [error, setError] = React.useState("");

  const parsed = emails
    .split(/[,\s;]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  const send = () => {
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
    onInvite?.(parsed, role);
    toast.success(t("invitationSentTo", { count: parsed.length }));
    setEmails("");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">
          <UserPlus className="size-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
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
              value={emails}
              onChange={(event) => {
                setEmails(event.target.value);
                setError("");
              }}
              placeholder="ana@acme.dev, rafi@acme.dev"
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
            <Select value={role} onValueChange={(value) => setRole(value === "owner" ? "owner" : "member")}>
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
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={send}>
            {t("sendInvitations")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
