"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  createGitConnectionAction,
  createRepositoryMappingAction,
  listRepositoriesAction,
  setupRepositoryWebhookAction,
  testRepositoryWebhookAction,
} from "@/app/actions/integrations";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Stepper } from "@/components/ui/stepper";
import type { GitConnectionView, GitProviderName, RepositoryMappingView } from "@/lib/integrations/connections";
import type { RemoteRepository } from "@/lib/integrations/git-api";
import type { ConnectProject } from "@/lib/integrations/status-rules";
import type { WebhookSetupStatus } from "@/lib/integrations/webhook-setup";

const NO_MOVE = "none";

export function useWebhookMessages() {
  const t = useTranslations("workspace");
  return {
    setup: (status: WebhookSetupStatus) =>
      ({
        created: t("gitWebhookCreated"),
        exists: t("gitWebhookExists"),
        manual: t("gitWebhookManual"),
        local: t("gitWebhookLocal"),
        forbidden: t("gitWebhookForbidden"),
        failed: t("gitWebhookFailed"),
      })[status],
    async sendTest(slug: string, id: string) {
      const result = await testRepositoryWebhookAction({ slug, id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const { status } = result.data;
      if (status === "sent") toast.success(t("gitTestSent"));
      else toast.error({ missing: t("gitTestMissing"), forbidden: t("gitWebhookForbidden"), failed: t("gitTestFailed") }[status]);
    },
  };
}

/** Connection → repository and project → ticket statuses → webhook test, in one place. */
export function ConnectRepository({
  slug,
  connections,
  mappings,
  projects,
  hasWorkspaceRules,
  onConnection,
  onMapping,
  onClose,
}: {
  slug: string;
  connections: GitConnectionView[];
  mappings: RepositoryMappingView[];
  projects: ConnectProject[];
  hasWorkspaceRules: boolean;
  onConnection: (row: GitConnectionView) => void;
  onMapping: (row: RepositoryMappingView) => void;
  onClose: () => void;
}) {
  const t = useTranslations("workspace");
  const router = useRouter();
  const webhook = useWebhookMessages();
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  const [provider, setProvider] = React.useState<GitProviderName>("github");
  const [name, setName] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("https://gitlab.com");
  const [installationId, setInstallationId] = React.useState("");
  const [token, setToken] = React.useState("");
  const [connectionId, setConnectionId] = React.useState(connections[0]?.id ?? "");
  const connection = connections.find((row) => row.id === connectionId);

  const [listed, setListed] = React.useState<{ repositories: RemoteRepository[]; truncated: boolean } | null>(null);
  const [listError, setListError] = React.useState("");
  const [typing, setTyping] = React.useState(false);
  const [repo, setRepo] = React.useState("");
  const [defaultBranch, setDefaultBranch] = React.useState("");
  const [projectKey, setProjectKey] = React.useState(projects[0]?.key ?? "");
  const project = projects.find((row) => row.key === projectKey);

  const [opened, setOpened] = React.useState(NO_MOVE);
  const [merged, setMerged] = React.useState(NO_MOVE);
  const [created, setCreated] = React.useState<{ id: string; message: string; ok: boolean } | null>(null);

  const changeProvider = (value: string) => {
    setProvider(value as GitProviderName);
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
      onConnection(result.data);
      setConnectionId(result.data.id);
      setName("");
      setInstallationId("");
      setToken("");
      toast.success(t("gitConnectionCreated"));
    } finally {
      setBusy(false);
    }
  };

  const loadRepositories = async () => {
    setStep(1);
    setListed(null);
    setListError("");
    setTyping(false);
    setRepo("");
    setDefaultBranch("");
    const result = await listRepositoriesAction({ slug, id: connectionId });
    if (result.ok) setListed(result.data);
    else {
      // The mapping still works without the list, so fall back to typing.
      setListError(result.error.message);
      setTyping(true);
    }
  };

  const toStatuses = () => {
    setOpened(project?.current.opened ?? NO_MOVE);
    setMerged(project?.current.merged ?? NO_MOVE);
    setStep(2);
  };

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await createRepositoryMappingAction({
        slug,
        projectKey,
        connectionId,
        repoFullName: repo.trim(),
        defaultBranch: defaultBranch.trim() || undefined,
        openedStatus: opened === NO_MOVE ? null : opened,
        mergedStatus: merged === NO_MOVE ? null : merged,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      onMapping(result.data);
      const setup = await setupRepositoryWebhookAction({ slug, id: result.data.id });
      const status = setup.ok ? setup.data.status : null;
      setCreated({
        id: result.data.id,
        message: setup.ok ? webhook.setup(setup.data.status) : setup.error.message,
        ok: status === "created" || status === "exists",
      });
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    if (!created || busy) return;
    setBusy(true);
    try {
      await webhook.sendTest(slug, created.id);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const taken = new Set(mappings.filter((row) => row.connectionId === connectionId).map((row) => row.repoFullName.toLowerCase()));
  const statusSelect = (id: string, label: string, value: string, onChange: (next: string) => void) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_MOVE}>{t("gitStatusNoMove")}</SelectItem>
          {project?.statuses.map((status) => (
            <SelectItem key={status.key} value={status.key}>
              {status.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="mt-3 grid gap-4 rounded-lg border border-border p-4">
      <Stepper
        current={step}
        label={t("gitConnectRepository")}
        steps={[
          { id: "connection", label: t("gitStepConnection") },
          { id: "repository", label: t("gitStepRepository") },
          { id: "statuses", label: t("gitStepStatuses") },
          { id: "test", label: t("gitStepTest") },
        ]}
      />

      {step === 0 ? (
        <>
          {connections.length > 0 ? (
            <div className="grid gap-1.5">
              <Label htmlFor="repo-mapping-connection">{t("gitUseConnection")}</Label>
              <Select value={connectionId} onValueChange={setConnectionId}>
                <SelectTrigger id="repo-mapping-connection" className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {connections.map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {row.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <h4 className="text-sm font-semibold">{t("gitNewConnection")}</h4>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void createConnection();
            }}
          >
            <fieldset disabled={busy} className="m-0 flex flex-wrap items-end gap-2 border-0 p-0">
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
        </>
      ) : null}

      {step === 1 ? (
        <div className="grid gap-3">
          {listError ? <p className="text-sm text-destructive">{listError}</p> : null}
          {typing ? (
            <div className="grid gap-1.5">
              <Label htmlFor="repo-mapping-repo">{t("repoFullName")}</Label>
              <Input
                id="repo-mapping-repo"
                value={repo}
                onChange={(event) => setRepo(event.target.value)}
                placeholder={connection?.provider === "github" ? "owner/repo" : "group/subgroup/project"}
                className="w-72 font-mono text-xs"
              />
            </div>
          ) : !listed ? (
            <p className="text-sm text-muted-foreground" role="status">
              {t("gitLoadingRepositories")}
            </p>
          ) : (
            <Command label={t("repoFullName")} className="h-auto rounded-md border border-border">
              <CommandInput placeholder={t("gitSearchRepositories")} />
              <CommandList className="max-h-56">
                <CommandEmpty>{t("gitNoRepositories")}</CommandEmpty>
                {listed.repositories.map((row) => (
                  <CommandItem
                    key={row.fullName}
                    value={row.fullName}
                    disabled={taken.has(row.fullName.toLowerCase())}
                    data-checked={repo === row.fullName}
                    onSelect={() => {
                      setRepo(row.fullName);
                      setDefaultBranch(row.defaultBranch ?? "");
                    }}
                  >
                    <span className="font-mono text-xs">{row.fullName}</span>
                    {repo === row.fullName ? <span className="ml-auto text-xs font-medium">{t("gitSelected")}</span> : null}
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          )}
          {listed?.truncated ? <p className="text-xs text-muted-foreground">{t("gitRepositoriesTruncated")}</p> : null}
          {!typing ? (
            <Button type="button" variant="link" size="sm" className="justify-self-start px-0" onClick={() => setTyping(true)}>
              {t("gitTypeRepository")}
            </Button>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="repo-mapping-project">{t("repoProject")}</Label>
              <Select value={projectKey} onValueChange={setProjectKey}>
                <SelectTrigger id="repo-mapping-project" className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((row) => (
                    <SelectItem key={row.key} value={row.key}>
                      {row.key} · {row.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="repo-mapping-branch">{t("repoDefaultBranch")}</Label>
              <Input
                id="repo-mapping-branch"
                value={defaultBranch}
                onChange={(event) => setDefaultBranch(event.target.value)}
                placeholder={t("repoBranchPlaceholder")}
                className="w-40 font-mono text-xs"
              />
            </div>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t("gitStatusesHint", { project: projectKey })}</p>
          <div className="flex flex-wrap gap-3">
            {statusSelect("git-status-opened", t("gitStatusOpened"), opened, setOpened)}
            {statusSelect("git-status-merged", t("gitStatusMerged"), merged, setMerged)}
          </div>
          {hasWorkspaceRules ? <p className="text-xs text-muted-foreground">{t("gitWorkspaceRulesNote")}</p> : null}
        </div>
      ) : null}

      {step === 3 && created ? (
        <div className="grid gap-2">
          <p role="status" className={created.ok ? "text-sm" : "text-sm text-destructive"}>
            {created.message}
          </p>
          <p className="text-sm text-muted-foreground">{t("gitTestHint")}</p>
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
          {step === 3 ? t("gitFlowDone") : t("cancel")}
        </Button>
        {step === 1 || step === 2 ? (
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setStep(step - 1)}>
            {t("gitFlowBack")}
          </Button>
        ) : null}
        {step === 0 ? (
          <Button type="button" size="sm" disabled={busy || !connection || projects.length === 0} onClick={() => void loadRepositories()}>
            {t("gitFlowNext")}
          </Button>
        ) : null}
        {step === 1 ? (
          <Button type="button" size="sm" disabled={!repo.trim() || !projectKey} onClick={toStatuses}>
            {t("gitFlowNext")}
          </Button>
        ) : null}
        {step === 2 ? (
          <Button type="button" size="sm" disabled={busy} aria-busy={busy || undefined} onClick={() => void connect()}>
            {t("gitConnectRepository")}
          </Button>
        ) : null}
        {step === 3 ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => void test()}>
            {t("gitSendTest")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
