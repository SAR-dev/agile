import type { GitRemote } from "./git-api";
import { requireOk } from "./http";

const GITHUB_EVENTS = ["push", "pull_request", "pull_request_review", "create", "delete", "check_run", "status", "deployment_status"];

type Options = {
  receiverUrl: string;
  /** Endpoints of this workspace that currently accept deliveries. */
  liveEndpointIds: readonly string[];
  endpoint: () => Promise<{ id: string; secret: string }>;
};

/**
 * `exists`: a hook for this workspace is already there. `manual`: the repository
 * has a hand-made hook to this server; a second one would deliver events twice.
 */
export async function ensureRemoteWebhook(remote: GitRemote, repo: string, options: Options): Promise<"created" | "exists" | "manual"> {
  const github = remote.provider === "github";
  const path = github ? `/repos/${repo.split("/").map(encodeURIComponent).join("/")}/hooks` : `/projects/${encodeURIComponent(repo)}/hooks`;
  const url = `${remote.apiBase.replace(/\/+$/, "")}${path}`;
  const headers: Record<string, string> = github
    ? { authorization: `Bearer ${remote.token}`, "x-github-api-version": "2022-11-28" }
    : { "PRIVATE-TOKEN": remote.token };
  const request = { headers, allowPrivateNetwork: remote.allowPrivateNetwork, caCert: remote.caCert };

  const listed = requireOk(await remote.http({ ...request, method: "GET", url: `${url}?per_page=100` }), "Webhook list");
  const hooks = (Array.isArray(listed) ? listed : []).map((hook) => {
    const value = hook as { url?: unknown; config?: { url?: unknown } };
    const target = github ? value.config?.url : value.url;
    return typeof target === "string" ? target : "";
  });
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
