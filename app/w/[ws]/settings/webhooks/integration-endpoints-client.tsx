"use client";

import { Plus, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  createIntegrationEndpointAction,
  deleteIntegrationEndpointAction,
  rotateIntegrationEndpointAction,
  setIntegrationEndpointEnabledAction,
} from "@/app/actions/integrations";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretReveal } from "@/components/ui/secret-reveal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format/date";
import type { CreatedEndpoint, IntegrationEndpointView } from "@/lib/integrations/endpoints";
import type { IntegrationProvider } from "@/lib/integrations/providers";

const PROVIDERS: IntegrationProvider[] = ["github", "gitlab", "gitea", "forgejo", "generic"];

/** Inbound webhook endpoints (G2): create with show-once secret, rotate, enable/disable, delete. */
export function IntegrationEndpointsClient({ slug, initial }: { slug: string; initial: IntegrationEndpointView[] }) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [provider, setProvider] = React.useState<IntegrationProvider>("github");
  const [busy, setBusy] = React.useState(false);
  const [revealed, setRevealed] = React.useState<CreatedEndpoint | null>(null);

  React.useEffect(() => setRows(initial), [initial]);

  const endpointUrl = (p: string) =>
    typeof window === "undefined" ? `/api/integrations/${p}` : `${window.location.origin}/api/integrations/${p}`;

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const result = await createIntegrationEndpointAction({ slug, provider, name: name.trim() });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((prev) => [...prev, result.data]);
    setName("");
    setRevealed(result.data);
    toast.success(t("endpointCreated"));
  };

  const [rotatingRow, setRotatingRow] = React.useState<IntegrationEndpointView | null>(null);
  const [deletingRow, setDeletingRow] = React.useState<IntegrationEndpointView | null>(null);

  const rotate = async (row: IntegrationEndpointView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await rotateIntegrationEndpointAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRotatingRow(null);
      setRows((prev) => prev.map((entry) => (entry.id === row.id ? result.data : entry)));
      setRevealed(result.data);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row: IntegrationEndpointView, enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setIntegrationEndpointEnabledAction({ slug, id: row.id, enabled });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => prev.map((entry) => (entry.id === row.id ? result.data : entry)));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: IntegrationEndpointView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteIntegrationEndpointAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingRow(null);
      setRows((prev) => prev.filter((entry) => entry.id !== row.id));
      if (revealed?.id === row.id) setRevealed(null);
      toast.success(t("endpointDeleted"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("integrationsTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("integrationsHint")}</p>

      {revealed ? (
        <div className="mt-3">
          <SecretReveal
            value={revealed.secret}
            title={t("endpointSecretTitle", { name: revealed.name })}
            description={t("endpointSecretDescription", { url: endpointUrl(revealed.provider) })}
            label={t("endpointSecretLabel")}
          />
        </div>
      ) : null}

      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="text-sm font-medium">{row.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{row.provider}</span>
            <span className="text-xs text-muted-foreground">
              {row.lastReceivedAt
                ? t("endpointLastReceived", { date: formatDateTime(row.lastReceivedAt, locale) })
                : t("endpointNeverReceived")}
            </span>
            <span className="ml-auto flex items-center gap-2">
              <Label className="flex items-center gap-1.5 text-xs font-normal">
                <Checkbox
                  aria-label={t("endpointEnabled")}
                  checked={row.enabled}
                  disabled={busy}
                  onCheckedChange={(checked) => void toggle(row, checked === true)}
                />
                {t("endpointEnabled")}
              </Label>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setRotatingRow(row)}>
                <RefreshCw className="size-4" /> {t("rotateEndpoint")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                className="text-destructive"
                onClick={() => setDeletingRow(row)}
              >
                {t("deleteEndpoint")}
              </Button>
            </span>
          </div>
        ))}
        {rows.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("integrationsEmpty")}</p> : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0 mt-4 flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="new-endpoint-name">{t("endpointName")}</Label>
            <Input id="new-endpoint-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="w-52" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-endpoint-provider">{t("endpointProvider")}</Label>
            <Select value={provider} onValueChange={(value) => setProvider(value as IntegrationProvider)}>
              <SelectTrigger id="new-endpoint-provider" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROVIDERS.map((option) => (
                  <SelectItem key={option} value={option} className="font-mono text-xs">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            <Plus className="size-4" /> {t("addEndpoint")}
          </Button>
        </fieldset>
      </form>

      <AlertDialog
        open={rotatingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setRotatingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("rotateEndpointTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("rotateEndpointBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (rotatingRow) void rotate(rotatingRow);
              }}
            >
              {t("rotateEndpoint")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deletingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setDeletingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteEndpointTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteEndpointBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingRow) void remove(deletingRow);
              }}
            >
              {t("deleteEndpoint")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
