"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTokenAction, revokeTokenAction } from "@/app/actions/api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import type { ApiTokenView } from "@/lib/api/tokens";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";

/** Owner-managed API tokens: mint (shown once), list, revoke. */
export function TokensClient({ slug, initial, canManage }: { slug: string; initial: ApiTokenView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [read, setRead] = React.useState(true);
  const [write, setWrite] = React.useState(false);
  const [plainToken, setPlainToken] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const create = async () => {
    const trimmed = name.trim();
    const scopes = [...(read ? ["read" as const] : []), ...(write ? ["write" as const] : [])];
    if (!trimmed || scopes.length === 0) return;
    setBusy(true);
    const result = await createTokenAction({ slug, name: trimmed, scopes });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setPlainToken(result.data.plainToken);
    const { plainToken: _plain, ...view } = result.data;
    setRows((prev) => [...prev, view]);
    setName("");
    toast.success(t("tokenCreatedToast"));
  };

  const [revokingRow, setRevokingRow] = React.useState<ApiTokenView | null>(null);

  const revoke = async (row: ApiTokenView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await revokeTokenAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRevokingRow(null);
      setRows((prev) => prev.map((item) => (item.id === result.data.id ? result.data : item)));
      toast.success(t("tokenRevoked"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("tokensTitle")}</h2>
        {plainToken ? (
          <div className="mb-4 rounded-lg border border-border bg-primary-subtle p-3">
            <p className="text-sm font-medium text-primary-strong">{t("tokenOnce")}</p>
            <div className="mt-2 flex items-center gap-2">
              <Input
                readOnly
                value={plainToken}
                aria-label={t("tokenOnce")}
                className="font-mono"
                onFocus={(event) => event.target.select()}
              />
              <CopyButton value={plainToken} />
              <Button type="button" variant="ghost" size="sm" onClick={() => setPlainToken(null)}>
                {t("tokenDone")}
              </Button>
            </div>
          </div>
        ) : null}
        <div className="divide-y divide-border rounded-lg border border-border">
          {rows.map((row) => (
            <div key={row.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", row.revokedAt && "opacity-60")}>
              <span className="text-sm font-medium">{row.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{row.prefix}…</span>
              {row.scopes.map((scope) => (
                <Lozenge key={scope}>{scope === "read" ? t("scopeRead") : t("scopeWrite")}</Lozenge>
              ))}
              <span className="text-xs text-muted-foreground">
                {t("tokenCreated", { date: formatDateTime(row.createdAt, locale) })}
                {" · "}
                {row.lastUsedAt ? t("tokenLastUsed", { date: formatDateTime(row.lastUsedAt, locale) }) : t("tokenNeverUsed")}
              </span>
              {row.revokedAt ? (
                <span className="ml-auto text-xs font-medium text-destructive">{t("tokenRevokedLabel")}</span>
              ) : canManage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => setRevokingRow(row)}
                  className="ml-auto text-destructive"
                >
                  {t("revokeToken")}
                </Button>
              ) : null}
            </div>
          ))}
          {rows.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("tokensEmpty")}</p> : null}
        </div>
        {canManage ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0 mt-4 flex flex-wrap items-end gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="new-token-name">{t("tokenName")}</Label>
                <Input id="new-token-name" value={name} onChange={(event) => setName(event.target.value)} className="w-52" />
              </div>
              <Label htmlFor="new-token-read" className="flex h-8 items-center gap-1.5 text-xs font-normal">
                <Checkbox
                  id="new-token-read"
                  aria-label={t("scopeRead")}
                  checked={read}
                  onCheckedChange={(checked) => setRead(checked === true)}
                />
                {t("scopeRead")}
              </Label>
              <Label htmlFor="new-token-write" className="flex h-8 items-center gap-1.5 text-xs font-normal">
                <Checkbox
                  id="new-token-write"
                  aria-label={t("scopeWrite")}
                  checked={write}
                  onCheckedChange={(checked) => setWrite(checked === true)}
                />
                {t("scopeWrite")}
              </Label>
              <Button type="submit" size="sm" disabled={busy || !name.trim() || (!read && !write)}>
                <Plus className="size-4" /> {t("addToken")}
              </Button>
            </fieldset>
          </form>
        ) : null}
      </section>

      <AlertDialog
        open={revokingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setRevokingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("revokeTokenTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("revokeTokenBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (revokingRow) void revoke(revokingRow);
              }}
            >
              {t("revokeToken")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
