"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  backfillGitConnectionAction,
  deleteGitConnectionAction,
  deleteRepositoryMappingAction,
  setGitConnectionEnabledAction,
  setupRepositoryWebhookAction,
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
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDateTime } from "@/lib/format/date";
import type { GitConnectionView, RepositoryMappingView } from "@/lib/integrations/connections";
import type { IntegrationDeliveryView } from "@/lib/integrations/delivery-log";
import { type RepoHealth, repoHealth } from "@/lib/integrations/repo-health";
import type { ConnectProject } from "@/lib/integrations/status-rules";
import type { WebhookRemovalStatus } from "@/lib/integrations/webhook-setup";
import { ConnectRepository, useWebhookMessages } from "./connect-repository";

const HEALTH_TONE = { ok: "done", warning: "progress", error: "danger", waiting: "neutral", off: "neutral" } as const satisfies Record<
  RepoHealth["state"],
  string
>;

/** Connected repositories with their last event, and the connections behind them. */
export function GitConnectionsClient({
  slug,
  initialConnections,
  initialMappings,
  projects,
  hasWorkspaceRules,
  deliveries,
  githubAppConfigured,
}: {
  slug: string;
  initialConnections: GitConnectionView[];
  initialMappings: RepositoryMappingView[];
  projects: ConnectProject[];
  hasWorkspaceRules: boolean;
  deliveries: IntegrationDeliveryView[];
  githubAppConfigured: boolean;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const router = useRouter();
  const webhook = useWebhookMessages();
  const [connections, setConnections] = React.useState(initialConnections);
  const [mappings, setMappings] = React.useState(initialMappings);
  const [busy, setBusy] = React.useState(false);
  const [deleting, setDeleting] = React.useState<GitConnectionView | null>(null);

  const [connecting, setConnecting] = React.useState(initialMappings.length === 0);

  React.useEffect(() => setConnections(initialConnections), [initialConnections]);
  React.useEffect(() => setMappings(initialMappings), [initialMappings]);

  const toggleConnection = async (row: GitConnectionView, enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setGitConnectionEnabledAction({ slug, id: row.id, enabled });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setConnections((prev) => prev.map((entry) => (entry.id === row.id ? result.data : entry)));
    } finally {
      setBusy(false);
    }
  };

  const removeConnection = async (row: GitConnectionView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteGitConnectionAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeleting(null);
      setConnections((prev) => prev.filter((entry) => entry.id !== row.id));
      setMappings((prev) => prev.filter((entry) => entry.connectionId !== row.id));
      toast.success(t("gitConnectionDeleted"));
      reportRemoval(result.data.webhook);
    } finally {
      setBusy(false);
    }
  };

  const backfill = async (row: GitConnectionView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await backfillGitConnectionAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(result.data.queued ? t("gitBackfillQueued") : t("gitBackfillDone", { count: result.data.linked ?? 0 }));
    } finally {
      setBusy(false);
    }
  };

  const reportRemoval = (status: WebhookRemovalStatus) => {
    if (status === "failed") toast.error(t("gitWebhookRemoveFailed"));
    else if (status === "removed") toast.success(t("gitWebhookRemoved"));
  };

  const setupWebhook = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setupRepositoryWebhookAction({ slug, id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const { status } = result.data;
      if (status === "created" || status === "exists") toast.success(webhook.setup(status));
      else toast.error(webhook.setup(status));
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await webhook.sendTest(slug, id);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const removeMapping = async (row: RepositoryMappingView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteRepositoryMappingAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setMappings((prev) => prev.filter((entry) => entry.id !== row.id));
      toast.success(t("repoMappingDeleted"));
      reportRemoval(result.data.webhook);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("gitSyncTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("gitSyncHint")}</p>
      {!githubAppConfigured ? <p className="mt-2 text-xs text-muted-foreground">{t("githubAppNotConfigured")}</p> : null}

      {connecting ? (
        <ConnectRepository
          slug={slug}
          connections={connections}
          mappings={mappings}
          projects={projects}
          hasWorkspaceRules={hasWorkspaceRules}
          onConnection={(row) => setConnections((prev) => [...prev, row])}
          onMapping={(row) => setMappings((prev) => [...prev, row])}
          onClose={() => {
            setConnecting(false);
            router.refresh();
          }}
        />
      ) : (
        <Button type="button" size="sm" className="mt-3" onClick={() => setConnecting(true)}>
          <Plus className="size-4" /> {t("gitConnectRepository")}
        </Button>
      )}

      <h3 className="mt-6 text-sm font-semibold">{t("repoMappingsTitle")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("repoMappingsHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {mappings.map((row) => {
          const health = repoHealth(row, connections.find((entry) => entry.id === row.connectionId)?.enabled ?? true, deliveries);
          return (
            <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="font-mono text-xs">{row.projectKey}</span>
              <span className="break-all font-mono text-xs">{row.repoFullName}</span>
              <span className="text-xs text-muted-foreground">
                {row.provider === "github" ? t("githubProviderName") : t("gitlabProviderName")} · {row.connectionName}
                {row.defaultBranch ? ` · ${row.defaultBranch}` : ""}
              </span>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void setupWebhook(row.id)}>
                  {t("gitWebhookSetup")}
                </Button>
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void sendTest(row.id)}>
                  {t("gitSendTest")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="text-destructive"
                  onClick={() => void removeMapping(row)}
                >
                  {t("deleteRepoMapping")}
                </Button>
              </span>
              <p className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <Lozenge tone={HEALTH_TONE[health.state]}>{t(`repoHealth.${health.state}`)}</Lozenge>
                {health.last ? (
                  <span className="text-muted-foreground">
                    {t("repoLastEvent", {
                      event: health.last.event ?? "–",
                      date: formatDateTime(health.last.createdAt, locale),
                    })}{" "}
                    {t(`deliveryOutcome.${health.last.outcome}`, { keys: health.last.note ?? "" })}
                  </span>
                ) : null}
                {health.state !== "ok" ? <span>{t(`repoHealthHint.${health.state}`)}</span> : null}
              </p>
            </div>
          );
        })}
        {mappings.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("gitNoMappings")}</p> : null}
      </div>

      <h3 className="mt-6 text-sm font-semibold">{t("gitConnectionsTitle")}</h3>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {connections.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="text-sm font-medium">{row.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{row.provider}</span>
            <span className="break-all font-mono text-xs text-muted-foreground">{row.baseUrl}</span>
            <span className="text-xs text-muted-foreground">
              {row.lastBackfilledAt
                ? t("gitLastBackfill", { date: formatDateTime(row.lastBackfilledAt, locale) })
                : t("gitNeverBackfilled")}
            </span>
            <span className="ml-auto flex items-center gap-2">
              <Label className="flex items-center gap-1.5 text-xs font-normal">
                <Checkbox
                  aria-label={t("gitEnabled")}
                  checked={row.enabled}
                  disabled={busy}
                  onCheckedChange={(checked) => void toggleConnection(row, checked === true)}
                />
                {t("gitEnabled")}
              </Label>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void backfill(row)}>
                {t("backfillGit")}
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={busy} className="text-destructive" onClick={() => setDeleting(row)}>
                {t("deleteGitConnection")}
              </Button>
            </span>
          </div>
        ))}
        {connections.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("gitNoConnections")}</p> : null}
      </div>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !busy && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteGitConnectionTitle", { name: deleting?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteGitConnectionBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) void removeConnection(deleting);
              }}
            >
              {t("deleteGitConnection")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
