"use client";

import { Hash, MessagesSquare, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  createSubscriptionAction,
  deleteSubscriptionAction,
  pingSubscriptionAction,
  retryDeliveryAction,
  rotateSubscriptionSecretAction,
} from "@/app/actions/webhooks";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EventLog, type EventLogItem } from "@/components/ui/event-log";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { OptionCard, OptionCardGrid } from "@/components/ui/option-card";
import { SecretReveal } from "@/components/ui/secret-reveal";
import { formatDateTime } from "@/lib/format/date";
import { CHAT_PRESETS } from "@/lib/webhooks/chat-presets";
import { WEBHOOK_EVENTS } from "@/lib/webhooks/events";
import type { DeliveryView, SubscriptionView } from "@/lib/webhooks/service";

/** Owner-managed webhook subscriptions and their recent deliveries. */
export function WebhooksClient({
  slug,
  initial,
  deliveries,
  canManage,
}: {
  slug: string;
  initial: SubscriptionView[];
  deliveries: DeliveryView[];
  canManage: boolean;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const router = useRouter();
  const [rows, setRows] = React.useState(initial);
  const [deliveryRows, setDeliveryRows] = React.useState(deliveries);
  const [url, setUrl] = React.useState("");
  const [selected, setSelected] = React.useState<string[]>(["ticket.created"]);
  const [busy, setBusy] = React.useState(false);
  const [secretReveal, setSecretReveal] = React.useState<{ subscriptionId: string; secret: string } | null>(null);

  React.useEffect(() => setRows(initial), [initial]);
  React.useEffect(() => setDeliveryRows(deliveries), [deliveries]);

  const toggleEvent = (event: string, on: boolean) =>
    setSelected((prev) => (on ? [...prev, event] : prev.filter((item) => item !== event)));

  const create = async () => {
    const trimmed = url.trim();
    if (!trimmed || selected.length === 0) return;
    setBusy(true);
    const result = await createSubscriptionAction({ slug, url: trimmed, events: selected });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((prev) => [...prev, result.data.subscription]);
    setUrl("");
    setSecretReveal({ subscriptionId: result.data.subscription.id, secret: result.data.secret });
    toast.success(t("webhookCreated"));
  };

  const [rotatingRow, setRotatingRow] = React.useState<SubscriptionView | null>(null);
  const [deletingRow, setDeletingRow] = React.useState<SubscriptionView | null>(null);

  const rotate = async (subscriptionId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await rotateSubscriptionSecretAction({ slug, id: subscriptionId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRotatingRow(null);
      setRows((prev) => prev.map((row) => (row.id === result.data.subscription.id ? result.data.subscription : row)));
      setSecretReveal({ subscriptionId: result.data.subscription.id, secret: result.data.secret });
    } finally {
      setBusy(false);
    }
  };

  const ping = async (row: SubscriptionView) => {
    setBusy(true);
    const result = await pingSubscriptionAction({ slug, id: row.id });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("webhookPingSent"));
    router.refresh();
  };

  const retry = async (deliveryId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await retryDeliveryAction({ slug, id: deliveryId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("retrySent"));
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: SubscriptionView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteSubscriptionAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingRow(null);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
      toast.success(t("webhookDeleted"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("webhooksTitle")}</h2>
        <div className="divide-y divide-border rounded-lg border border-border">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.url}</span>
              {row.events.map((event) => (
                <Lozenge key={event}>{event}</Lozenge>
              ))}
              {canManage ? (
                <>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void ping(row)}>
                    {t("testPingWebhook")}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setRotatingRow(row)}>
                    {t("rotateWebhookSecret")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setDeletingRow(row)}
                    className="text-destructive"
                  >
                    {t("deleteWebhook")}
                  </Button>
                </>
              ) : null}
            </div>
          ))}
          {rows.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("webhooksEmpty")}</p> : null}
        </div>
        {canManage ? (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-sm font-medium">{t("chatPresetsTitle")}</p>
            <OptionCardGrid>
              {CHAT_PRESETS.map((preset) => (
                <OptionCard
                  key={preset.id}
                  title={t(`chatPreset.${preset.id}` as "chatPreset.slack")}
                  description={preset.id === "teams" ? `${t("chatPresetHint")} ${t("chatPresetTeamsHint")}` : t("chatPresetHint")}
                  icon={preset.id === "slack" ? Hash : preset.id === "discord" ? MessagesSquare : Users}
                  useLabel={t("chatPresetUse")}
                  onUse={() => {
                    setUrl(preset.urlPrefix);
                    document.getElementById("new-webhook-url")?.focus();
                  }}
                />
              ))}
            </OptionCardGrid>
          </div>
        ) : null}
        {canManage ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0 mt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid flex-1 gap-1.5">
                  <Label htmlFor="new-webhook-url">{t("webhookUrl")}</Label>
                  <Input
                    id="new-webhook-url"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    placeholder={t("webhookUrlPlaceholder")}
                    className="font-mono"
                  />
                </div>
                <Button type="submit" size="sm" disabled={busy || !url.trim() || selected.length === 0}>
                  <Plus className="size-4" /> {t("addWebhook")}
                </Button>
              </div>
              <div className="flex flex-wrap gap-3">
                {WEBHOOK_EVENTS.map((event) => (
                  <Label key={event} className="flex items-center gap-1.5 font-mono text-xs font-normal">
                    <Checkbox
                      aria-label={event}
                      checked={selected.includes(event)}
                      onCheckedChange={(checked) => toggleEvent(event, checked === true)}
                    />
                    {event}
                  </Label>
                ))}
              </div>
            </fieldset>
          </form>
        ) : null}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("deliveriesTitle")}</h2>
        {deliveryRows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("deliveriesEmpty")}</p>
        ) : (
          <EventLog
            items={deliveryRows.map(
              (row): EventLogItem => ({
                id: row.id,
                title: row.event,
                time: formatDateTime(row.createdAt, locale),
                statusLabel: row.status,
                tone: row.status === "delivered" ? "success" : row.status === "failed" ? "error" : "info",
                detail: [
                  t("deliveryAttempts", { count: row.attempts }),
                  row.lastStatusCode ? `HTTP ${row.lastStatusCode}` : null,
                  row.lastError,
                ]
                  .filter(Boolean)
                  .join(" · "),
                canRetry: row.status !== "delivered" && canManage,
              }),
            )}
            onRetry={retry}
            disabled={busy}
          />
        )}
      </section>

      <AlertDialog
        open={rotatingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setRotatingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("rotateWebhookTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("rotateWebhookBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (rotatingRow) void rotate(rotatingRow.id);
              }}
            >
              {t("rotateWebhookSecret")}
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
            <AlertDialogTitle>{t("deleteWebhookTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteWebhookBody")}</AlertDialogDescription>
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
              {t("deleteWebhook")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={secretReveal !== null} onOpenChange={(open) => !open && setSecretReveal(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="sr-only">
            <DialogTitle>{t("secretDialogTitle")}</DialogTitle>
            <DialogDescription>{t("secretDialogDescription")}</DialogDescription>
          </DialogHeader>
          {secretReveal ? (
            <SecretReveal
              value={secretReveal.secret}
              disabled={busy}
              onRotate={canManage ? () => void rotate(secretReveal.subscriptionId) : undefined}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
