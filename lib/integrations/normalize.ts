import { extractIssueKeys } from "@/lib/devlinks/keys";
import type { DevLinkKind, DevLinkState } from "@/lib/devlinks/service";
import type { IntegrationProvider } from "./providers";

/**
 * Provider payload normalization (G2): turns GitHub/GitLab/Gitea/Forgejo
 * deliveries into dev-link writes + issue keys. Pure and defensive —
 * payloads are untrusted JSON, so every read goes through typed helpers
 * and unknown shapes normalize to null (the receiver still answers 200).
 */
export type NormalizedDevLink = {
  kind: DevLinkKind;
  externalId: string;
  issueKey: string;
  title: string;
  url: string | null;
  state: DevLinkState;
  detail: Record<string, unknown>;
};

export type NormalizedEvent = {
  provider: IntegrationProvider;
  action: string;
  devLinks: NormalizedDevLink[];
  /** Issue keys for events without dev links (e.g. checks_failed, G6). */
  issueKeys: string[];
};

type Rec = Record<string, unknown>;

const rec = (value: unknown): Rec => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : {});
const str = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const arr = (value: unknown): Rec[] => (Array.isArray(value) ? value.map((entry) => rec(entry)) : []);
const bool = (value: unknown): boolean => value === true;

function linksForKeys(base: Omit<NormalizedDevLink, "issueKey">, texts: readonly (string | null | undefined)[]): NormalizedDevLink[] {
  return extractIssueKeys(texts).map((issueKey) => ({ ...base, issueKey }));
}

function prState(fields: { merged: boolean; state: string | null; draft: boolean }): DevLinkState {
  if (fields.merged) return "merged";
  if (fields.state === "closed") return "closed";
  if (fields.draft) return "draft";
  return "open";
}

/** GitHub-style pull_request payloads (GitHub + Gitea/Forgejo share the shape). */
function githubStylePr(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const pr = rec(payload.pull_request);
  if (!pr.title) return null;
  const action = str(payload.action) ?? "synchronize";
  const repository = rec(payload.repository);
  const head = rec(pr.head);
  const user = rec(pr.user);
  const merged = bool(pr.merged);
  const state = prState({ merged, state: str(pr.state), draft: bool(pr.draft) });
  const number = num(pr.number);
  const externalId = num(pr.id) !== null ? String(pr.id) : number !== null ? `${str(repository.full_name) ?? provider}#${number}` : null;
  if (!externalId) return null;
  const trail = [str(head.ref), str(pr.title), str(pr.body)];
  const mappedAction = merged
    ? "merged"
    : action === "ready_for_review"
      ? "ready"
      : action === "closed"
        ? "closed"
        : action === "opened" || action === "reopened"
          ? "opened"
          : "synchronized";
  return {
    provider,
    action: mappedAction,
    issueKeys: extractIssueKeys(trail),
    devLinks: linksForKeys(
      {
        kind: "pr",
        externalId,
        title: str(pr.title) ?? `PR #${number ?? ""}`,
        url: str(pr.html_url),
        state,
        detail: { number: number ?? undefined, branch: str(head.ref) ?? undefined, author: str(user.login) ?? undefined },
      },
      trail,
    ),
  };
}

function pushEvent(provider: IntegrationProvider, payload: Rec, kind: "commit" | "branch"): NormalizedEvent | null {
  const commits = arr(payload.commits);
  const ref = str(payload.ref);
  const branchName = ref?.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : null;
  const repository = rec(payload.repository);
  const links: NormalizedDevLink[] = [];
  for (const commit of commits) {
    const sha = str(commit.id);
    const message = str(commit.message);
    if (!sha || !message) continue;
    const title = message.split("\n")[0] ?? message;
    const author = rec(commit.author);
    links.push(
      ...linksForKeys(
        {
          kind: "commit",
          externalId: sha,
          title,
          url: str(commit.url),
          state: "success",
          detail: { sha: sha.slice(0, 7), author: str(author.username) ?? str(author.name) ?? undefined },
        },
        [message],
      ),
    );
  }
  if (links.length === 0 && kind === "branch" && branchName) {
    const repoUrl = str(repository.html_url);
    links.push(
      ...linksForKeys(
        {
          kind: "branch",
          externalId: `${str(repository.full_name) ?? provider}:${branchName}`,
          title: branchName,
          url: repoUrl ? `${repoUrl}/tree/${branchName}` : null,
          state: "active",
          detail: { branch: branchName },
        },
        [branchName],
      ),
    );
  }
  if (links.length === 0) return null;
  return {
    provider,
    action: kind === "branch" ? "created" : "push",
    issueKeys: [...new Set(links.map((link) => link.issueKey))],
    devLinks: links,
  };
}

function gitlabMr(payload: Rec): NormalizedEvent | null {
  const attrs = rec(payload.object_attributes);
  const title = str(attrs.title);
  if (!title) return null;
  const project = rec(payload.project);
  const iid = num(attrs.iid);
  if (iid === null) return null;
  const externalId = `${str(project.path_with_namespace) ?? "gitlab"}:${iid}`;
  const merged = str(attrs.state) === "merged" || Boolean(attrs.merged_at);
  const state: DevLinkState = merged
    ? "merged"
    : str(attrs.state) === "closed"
      ? "closed"
      : bool(attrs.draft) || bool(attrs.work_in_progress)
        ? "draft"
        : "open";
  const rawAction = str(attrs.action) ?? "update";
  const action = merged
    ? "merged"
    : rawAction === "open"
      ? "opened"
      : rawAction === "close"
        ? "closed"
        : rawAction === "update"
          ? "synchronized"
          : rawAction;
  const trail = [str(attrs.source_branch), title, str(attrs.description)];
  const webUrl = str(attrs.url) ?? (str(project.web_url) ? `${project.web_url}/-/merge_requests/${iid}` : null);
  const user = rec(payload.user);
  return {
    provider: "gitlab",
    action,
    issueKeys: extractIssueKeys(trail),
    devLinks: linksForKeys(
      {
        kind: "mr",
        externalId,
        title,
        url: webUrl,
        state,
        detail: { number: iid, branch: str(attrs.source_branch) ?? undefined, author: str(user.username) ?? undefined },
      },
      trail,
    ),
  };
}

function checksFailed(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const check = rec(payload.check_run);
  if (str(payload.action) !== "completed" || str(check.conclusion) !== "failure") return null;
  const texts: (string | null)[] = [];
  for (const pr of arr(check.pull_requests)) {
    texts.push(str(pr.title), str(pr.body), str(rec(pr.head).ref));
  }
  const issueKeys = extractIssueKeys(texts);
  if (issueKeys.length === 0) return null;
  return { provider, action: "checks_failed", issueKeys, devLinks: [] };
}

/** Normalizes one provider delivery; null when the shape carries nothing linkable. */
export function normalizeEvent(provider: IntegrationProvider, payload: unknown): NormalizedEvent | null {
  const body = rec(payload);
  switch (provider) {
    case "github": {
      if (body.pull_request) return githubStylePr(provider, body);
      if (body.check_run) return checksFailed(provider, body);
      if (Array.isArray(body.commits)) return pushEvent(provider, body, "commit");
      if (str(body.ref_type) === "branch") return pushEvent(provider, body, "branch");
      return null;
    }
    case "gitea":
    case "forgejo": {
      if (body.pull_request) return githubStylePr(provider, body);
      if (Array.isArray(body.commits) || body.head_commit) {
        const commits = Array.isArray(body.commits) ? body : { ...body, commits: body.head_commit ? [body.head_commit] : [] };
        return pushEvent(provider, commits, "commit");
      }
      if (str(body.ref_type) === "branch") return pushEvent(provider, body, "branch");
      return null;
    }
    case "gitlab": {
      if (str(body.object_kind) === "merge_request") return gitlabMr(body);
      if (str(body.object_kind) === "push")
        return pushEvent(provider, body, Array.isArray(body.commits) && body.commits.length > 0 ? "commit" : "branch");
      return null;
    }
    case "generic":
      return null;
  }
}
