import type { GitRemote } from "./git-api";
import { requireOk } from "./http";

const GITHUB_EVENTS = ["push", "pull_request", "pull_request_review", "create", "delete", "check_run", "status", "deployment_status"];

type Options = {
  receiverUrl: string;
  /** Endpoints of this workspace that currently accept deliveries. */
  liveEndpointIds: readonly string[];
  endpoint: () => Promise<{ id: string; secret: string }>;
};

async function listHooks(remote: GitRemote, repo: string) {
  const github = remote.provider === "github";
  const path = github ? `/repos/${repo.split("/").map(encodeURIComponent).join("/")}/hooks` : `/projects/${encodeURIComponent(repo)}/hooks`;
  const url = `${remote.apiBase.replace(/\/+$/, "")}${path}`;
  const headers: Record<string, string> = github
    ? { authorization: `Bearer ${remote.token}`, "x-github-api-version": "2022-11-28" }
    : { "PRIVATE-TOKEN": remote.token };
  const request = { headers, allowPrivateNetwork: remote.allowPrivateNetwork, caCert: remote.caCert };

  const listed = requireOk(await remote.http({ ...request, method: "GET", url: `${url}?per_page=100` }), "Webhook list");
  const hooks = (Array.isArray(listed) ? listed : []).map((hook) => {
    const value = hook as { id?: unknown; url?: unknown; config?: { url?: unknown } };
    const target = github ? value.config?.url : value.url;
    return { id: typeof value.id === "number" ? value.id : null, url: typeof target === "string" ? target : "" };
  });
  return { github, url, request, hooks };
}

/**
 * Ids of the hooks Agile made for this workspace: only those carry `?source=<endpoint id>`.
 * Matched by that id, not the host, so a changed APP_URL does not orphan them.
 */
function ownHookIds(hooks: { id: number | null; url: string }[], endpointIds: readonly string[]): number[] {
  return hooks.flatMap((hook) => {
    const source = URL.canParse(hook.url) ? new URL(hook.url).searchParams.get("source") : null;
    return hook.id !== null && source && endpointIds.includes(source) ? [hook.id] : [];
  });
}

/** Deletes this workspace's automatic hooks and returns how many there were. Hand-made hooks stay. */
export async function removeRemoteWebhook(remote: GitRemote, repo: string, endpointIds: readonly string[]): Promise<number> {
  const { url, request, hooks } = await listHooks(remote, repo);
  const own = ownHookIds(hooks, endpointIds);
  for (const id of own) requireOk(await remote.http({ ...request, method: "DELETE", url: `${url}/${id}` }), "Webhook removal");
  return own.length;
}

/** Asks the Git host to send a test delivery. False when this workspace has no automatic hook there. */
export async function testRemoteWebhook(remote: GitRemote, repo: string, endpointIds: readonly string[]): Promise<boolean> {
  const { github, url, request, hooks } = await listHooks(remote, repo);
  const [id] = ownHookIds(hooks, endpointIds);
  if (id === undefined) return false;
  const test = github ? `${url}/${id}/pings` : `${url}/${id}/test/push_events`;
  requireOk(await remote.http({ ...request, method: "POST", url: test }), "Webhook test");
  return true;
}

/**
 * `exists`: a hook for this workspace is already there. `manual`: the repository
 * has a hand-made hook to this server; a second one would deliver events twice.
 */
export async function ensureRemoteWebhook(remote: GitRemote, repo: string, options: Options): Promise<"created" | "exists" | "manual"> {
  const { github, url, request, hooks: listed } = await listHooks(remote, repo);
  const hooks = listed.map((hook) => hook.url);
  if (options.liveEndpointIds.some((id) => hooks.includes(`${options.receiverUrl}?source=${id}`))) return "exists";
  if (hooks.includes(options.receiverUrl)) return "manual";

  const { id, secret } = await options.endpoint();
  const target = `${options.receiverUrl}?source=${id}`;
  const body = github
    ? { name: "web", active: true, events: GITHUB_EVENTS, config: { url: target, content_type: "json", secret, insecure_ssl: "0" } }
    : {
        url: target,
        token: secret,
        push_events: true,
        merge_requests_events: true,
        pipeline_events: true,
        deployment_events: true,
        enable_ssl_verification: true,
      };
  requireOk(await remote.http({ ...request, method: "POST", url, body: JSON.stringify(body) }), "Webhook creation");
  return "created";
}
