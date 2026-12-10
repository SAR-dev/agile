"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createSubscriptionAction, deleteSubscriptionAction } from "@/app/actions/webhooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";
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
  const [rows, setRows] = React.useState(initial);
  const [url, setUrl] = React.useState("");
  const [selected, setSelected] = React.useState<string[]>(["issue.created"]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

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
    setRows((prev) => [...prev, result.data]);
    setUrl("");
    toast.success(t("webhookCreated"));
  };

  const remove = (row: SubscriptionView) => {
    setBusy(true);
    void deleteSubscriptionAction({ slug, id: row.id }).then((result) => {
      setBusy(false);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => prev.filter((item) => item.id !== row.id));
      toast.success(t("webhookDeleted"));
    });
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
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove(row)} className="text-destructive">
                  {t("deleteWebhook")}
                </Button>
              ) : null}
            </div>
          ))}
          {rows.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("webhooksEmpty")}</p> : null}
        </div>
        {canManage ? (
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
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
                  <Checkbox checked={selected.includes(event)} onCheckedChange={(checked) => toggleEvent(event, checked === true)} />
                  {event}
                </Label>
              ))}
            </div>
          </form>
        ) : null}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("deliveriesTitle")}</h2>
        <div className="divide-y divide-border rounded-lg border border-border">
          {deliveries.map((row) => (
            <div key={row.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2 text-xs")}>
              <span className="font-mono">{row.event}</span>
              <Lozenge>{row.status}</Lozenge>
              <span className="text-muted-foreground">
                {t("deliveryAttempts", { count: row.attempts })}
                {row.lastStatusCode ? ` · HTTP ${row.lastStatusCode}` : ""}
                {row.lastError ? ` · ${row.lastError}` : ""}
              </span>
              <span className="ml-auto text-muted-foreground">{formatDateTime(row.createdAt, locale)}</span>
            </div>
          ))}
          {deliveries.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("deliveriesEmpty")}</p> : null}
        </div>
      </section>
    </div>
  );
}
