"use client";

import { Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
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
import { Lozenge } from "@/components/ui/lozenge";
import { SecretReveal } from "@/components/ui/secret-reveal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GIT_RECIPE_IDS, recipeNameKey } from "@/lib/automations/recipes";
import { formatDateTime } from "@/lib/format/date";
import type { IntegrationDeliveryView } from "@/lib/integrations/delivery-log";
import type { CreatedEndpoint, IntegrationEndpointView } from "@/lib/integrations/endpoints";
import { type IntegrationProvider, PROVIDER_EVENTS } from "@/lib/integrations/providers";

const PROVIDERS: IntegrationProvider[] = ["github", "gitlab", "generic"];

const FAILED_OUTCOMES = new Set(["failed", "invalid_payload", "rate_limited"]);

/** Setup steps and the latest deliveries for one endpoint. */
function EndpointDetails({
  provider,
  url,
  deliveries,
  defaultOpen,
}: {
  provider: IntegrationProvider;
  url: string;
  deliveries: IntegrationDeliveryView[];
  defaultOpen: boolean;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const events = PROVIDER_EVENTS[provider];
  return (
    <details className="w-full text-sm" open={defaultOpen || undefined}>
      <summary className="cursor-pointer text-xs font-medium text-primary-strong">{t("endpointDetails")}</summary>
      <div className="mt-2 grid gap-2">
        <p className="break-all font-mono text-xs" suppressHydrationWarning>
          {url}
        </p>
        {events.length > 0 ? <p>{t("endpointEvents", { events: events.join(", ") })}</p> : null}
        <p className="text-muted-foreground">{t(`endpointSetup.${provider}`)}</p>
        <h3 className="mt-1 font-semibold">{t("endpointDeliveries")}</h3>
        {deliveries.length === 0 ? <p className="text-muted-foreground">{t("endpointNoDeliveries")}</p> : null}
        <ul className="grid gap-1">
          {deliveries.map((delivery) => (
            <li key={delivery.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(delivery.createdAt, locale)}</span>
              {delivery.event ? <span className="font-mono">{delivery.event}</span> : null}
              <span className={FAILED_OUTCOMES.has(delivery.outcome) ? "font-medium text-destructive" : undefined}>
                {t(`deliveryOutcome.${delivery.outcome}`, { keys: delivery.note ?? "" })}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{t("endpointRejectedHint")}</p>
      </div>
    </details>
  );
}

/** Links that open a ready-made rule for pull request events. */
function WorkflowPresets({ slug }: { slug: string }) {
  const t = useTranslations("workspace");
  return (
    <div className="mt-3 rounded-md border border-border p-3 text-sm">
      <h3 className="font-semibold">{t("gitPresetsTitle")}</h3>
      <p className="text-muted-foreground">{t("gitPresetsHint")}</p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {GIT_RECIPE_IDS.map((id) => (
          <li key={id}>
            <Link href={`/w/${slug}/settings/automations?recipe=${id}`} className="font-medium text-primary-strong hover:underline">
              {t(recipeNameKey(id) as never)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Inbound webhook endpoints (G2): create with show-once secret, rotate, enable/disable, delete. */
export function IntegrationEndpointsClient({
  slug,
  initial,
  deliveries = [],
}: {
  slug: string;
  initial: IntegrationEndpointView[];
  deliveries?: IntegrationDeliveryView[];
}) {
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
            {deliveries.find((d) => d.endpointId === row.id)?.outcome === "failed" ? (
              <Lozenge tone="danger">{t("endpointLastFailed")}</Lozenge>
            ) : null}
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
            <EndpointDetails
              provider={row.provider}
              url={endpointUrl(row.provider)}
              deliveries={deliveries.filter((d) => d.endpointId === row.id)}
              defaultOpen={revealed?.id === row.id}
            />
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
      {rows.some((row) => row.provider !== "generic") ? <WorkflowPresets slug={slug} /> : null}
    </section>
  );
}
