"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  backfillGitConnectionAction,
  createGitConnectionAction,
  createRepositoryMappingAction,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format/date";
import type { GitConnectionView, GitProviderName, RepositoryMappingView } from "@/lib/integrations/connections";

/** Two-way Git sync (Phase 5): connections, repository mappings and backfill. */
export function GitConnectionsClient({
  slug,
  initialConnections,
  initialMappings,
  projects,
  githubAppConfigured,
}: {
  slug: string;
  initialConnections: GitConnectionView[];
  initialMappings: RepositoryMappingView[];
  projects: { key: string; name: string }[];
  githubAppConfigured: boolean;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const [connections, setConnections] = React.useState(initialConnections);
  const [mappings, setMappings] = React.useState(initialMappings);
  const [provider, setProvider] = React.useState<GitProviderName>("github");
  const [name, setName] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("https://gitlab.com");
  const [installationId, setInstallationId] = React.useState("");
  const [token, setToken] = React.useState("");
  const [projectKey, setProjectKey] = React.useState(projects[0]?.key ?? "");
  const [connectionId, setConnectionId] = React.useState(initialConnections[0]?.id ?? "");
  const [repo, setRepo] = React.useState("");
  const [defaultBranch, setDefaultBranch] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [deleting, setDeleting] = React.useState<GitConnectionView | null>(null);

  React.useEffect(() => setConnections(initialConnections), [initialConnections]);
  React.useEffect(() => setMappings(initialMappings), [initialMappings]);
  React.useEffect(() => {
    if (!connectionId && connections[0]) setConnectionId(connections[0].id);
  }, [connections, connectionId]);

  const changeProvider = (value: string) => {
    const next = value as GitProviderName;
    setProvider(next);
    setBaseUrl("https://gitlab.com");
    setToken("");
    setInstallationId("");
  };

  const createConnection = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      const input =
        provider === "github"
          ? { slug, provider, name: name.trim(), installationId: installationId.trim() }
          : { slug, provider, name: name.trim(), baseUrl: baseUrl.trim(), token: token.trim() };
      const result = await createGitConnectionAction(input);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setConnections((prev) => [...prev, result.data]);
      setConnectionId(result.data.id);
      setName("");
      setInstallationId("");
      setToken("");
      toast.success(t("gitConnectionCreated"));
    } finally {
      setBusy(false);
    }
  };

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

  const reportWebhook = async (id: string) => {
    const result = await setupRepositoryWebhookAction({ slug, id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    const { status } = result.data;
    const message = {
      created: t("gitWebhookCreated"),
      exists: t("gitWebhookExists"),
      manual: t("gitWebhookManual"),
      local: t("gitWebhookLocal"),
      forbidden: t("gitWebhookForbidden"),
      failed: t("gitWebhookFailed"),
    }[status];
    if (status === "created" || status === "exists") toast.success(message);
    else toast.error(message);
  };

  const setupWebhook = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await reportWebhook(id);
    } finally {
      setBusy(false);
    }
  };

  const createMapping = async () => {
    if (busy || !projectKey || !connectionId || !repo.trim()) return;
    setBusy(true);
    try {
      const result = await createRepositoryMappingAction({
        slug,
        projectKey,
        connectionId,
        repoFullName: repo.trim(),
        defaultBranch: defaultBranch.trim() || undefined,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setMappings((prev) => [...prev, result.data]);
      setRepo("");
      setDefaultBranch("");
      toast.success(t("repoMappingCreated"));
      await reportWebhook(result.data.id);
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
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("gitSyncTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("gitSyncHint")}</p>
      {!githubAppConfigured ? <p className="mt-2 text-xs text-muted-foreground">{t("githubAppNotConfigured")}</p> : null}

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

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void createConnection();
        }}
      >
        <fieldset disabled={busy} className="m-0 mt-4 flex flex-wrap items-end gap-2 border-0 p-0">
          <div className="grid gap-1.5">
            <Label htmlFor="git-connection-name">{t("gitConnectionName")}</Label>
            <Input
              id="git-connection-name"
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              className="w-44"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="git-connection-provider">{t("gitProvider")}</Label>
            <Select value={provider} onValueChange={changeProvider}>
              <SelectTrigger id="git-connection-provider" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="github">{t("githubProviderName")}</SelectItem>
                <SelectItem value="gitlab">{t("gitlabProviderName")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {provider === "gitlab" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="git-connection-base">{t("gitBaseUrl")}</Label>
              <Input
                id="git-connection-base"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                className="w-64 font-mono text-xs"
              />
            </div>
          ) : null}
          {provider === "github" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="git-connection-installation">{t("gitInstallationId")}</Label>
              <Input
                id="git-connection-installation"
                value={installationId}
                onChange={(event) => setInstallationId(event.target.value)}
                className="w-40 font-mono text-xs"
              />
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="git-connection-token">{t("gitToken")}</Label>
              <Input
                id="git-connection-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                className="w-56 font-mono text-xs"
              />
            </div>
          )}
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            <Plus className="size-4" /> {t("addGitConnection")}
          </Button>
        </fieldset>
        <p className="mt-1 text-xs text-muted-foreground">{provider === "github" ? t("gitGithubHint") : t("gitGitlabHint")}</p>
      </form>

      <h3 className="mt-6 text-sm font-semibold">{t("repoMappingsTitle")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("repoMappingsHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {mappings.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="font-mono text-xs">{row.projectKey}</span>
            <span className="break-all font-mono text-xs">{row.repoFullName}</span>
            <span className="text-xs text-muted-foreground">
              {row.provider === "github" ? t("githubProviderName") : t("gitlabProviderName")} · {row.connectionName}
              {row.defaultBranch ? ` · ${row.defaultBranch}` : ""}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              className="ml-auto"
              onClick={() => void setupWebhook(row.id)}
            >
              {t("gitWebhookSetup")}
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
          </div>
        ))}
        {mappings.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("gitNoMappings")}</p> : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void createMapping();
        }}
      >
        <fieldset disabled={busy || connections.length === 0} className="m-0 mt-4 flex flex-wrap items-end gap-2 border-0 p-0">
          <div className="grid gap-1.5">
            <Label htmlFor="repo-mapping-project">{t("repoProject")}</Label>
            <Select value={projectKey} onValueChange={setProjectKey}>
              <SelectTrigger id="repo-mapping-project" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.key} value={project.key}>
                    {project.key} · {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="repo-mapping-connection">{t("gitConnectionName")}</Label>
            <Select value={connectionId} onValueChange={setConnectionId}>
              <SelectTrigger id="repo-mapping-connection" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {connections.map((connection) => (
                  <SelectItem key={connection.id} value={connection.id}>
                    {connection.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="repo-mapping-repo">{t("repoFullName")}</Label>
            <Input
              id="repo-mapping-repo"
              value={repo}
              onChange={(event) => setRepo(event.target.value)}
              placeholder={provider === "github" ? "owner/repo" : "group/subgroup/project"}
              className="w-56 font-mono text-xs"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="repo-mapping-branch">{t("repoDefaultBranch")}</Label>
            <Input
              id="repo-mapping-branch"
              value={defaultBranch}
              onChange={(event) => setDefaultBranch(event.target.value)}
              placeholder={t("repoBranchPlaceholder")}
              className="w-32 font-mono text-xs"
            />
          </div>
          <Button type="submit" size="sm" disabled={busy || !repo.trim() || connections.length === 0}>
            <Plus className="size-4" /> {t("addRepoMapping")}
          </Button>
        </fieldset>
      </form>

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
