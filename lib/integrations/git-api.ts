import { type GitHttpClient, type GitHttpResponse, GitUpstreamError, requireOk } from "./http";

export type GitProvider = "github" | "gitlab";

/** A resolved provider-API endpoint: credentials already exchanged/decrypted by the caller. */
export type GitRemote = {
  provider: GitProvider;
  /** Canonical API base: `https://api.github.com` (or Enterprise `/api/v3`); GitLab instance + `/api/v4`. */
  apiBase: string;
  token: string;
  allowPrivateNetwork: boolean;
  caCert?: string;
  http: GitHttpClient;
};

/** One open or recently-closed pull/merge request as the provider API reports it. */
export type RemotePullRequest = {
  id: number | null;
  number: number;
  title: string;
  body: string;
  url: string | null;
  state: "open" | "draft" | "merged" | "closed";
  branch: string | null;
  headSha: string | null;
  author: string | null;
  updatedAt: string | null;
  mergeSha: string | null;
};

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : {});
const str = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
/** Encodes a branch/ref path segment-wise so slashes stay path separators. */
export function encodeRefPath(ref: string): string {
  return ref.split("/").map(encodeURIComponent).join("/");
}

function headersFor(remote: GitRemote): Record<string, string> {
  return remote.provider === "github"
    ? { authorization: `Bearer ${remote.token}`, "x-github-api-version": "2022-11-28" }
    : { "PRIVATE-TOKEN": remote.token };
}

/** A page of 100 GitHub pull requests is well over the client's 1 MiB default. */
const LIST_MAX_BYTES = 10 * 1_048_576;

async function call(
  remote: GitRemote,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  maxResponseBytes?: number,
): Promise<GitHttpResponse> {
  return remote.http({
    method,
    url: `${remote.apiBase.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`,
    headers: headersFor(remote),
    body: body === undefined ? undefined : JSON.stringify(body),
    allowPrivateNetwork: remote.allowPrivateNetwork,
    caCert: remote.caCert,
    maxResponseBytes,
  });
}

function githubRepoPath(repo: string): string {
  const parts = repo.split("/").filter(Boolean);
  if (parts.length !== 2) throw new GitUpstreamError(`GitHub repository must be owner/repo, got "${repo}"`, "repoFormat");
  return `/repos/${encodeURIComponent(parts[0] as string)}/${encodeURIComponent(parts[1] as string)}`;
}

function gitlabProjectPath(repo: string): string {
  return `/projects/${encodeURIComponent(repo)}`;
}

/**
 * Creates a branch at the repository's default-branch head. An already
 * existing branch is a success (`existed: true`), so the ticket button is
 * safe to press twice. `repo` is returned as the provider spells it.
 */
export async function createRemoteBranch(
  remote: GitRemote,
  repo: string,
  branch: string,
  defaultBranch?: string | null,
): Promise<{ existed: boolean; sha: string | null; repo: string }> {
  if (remote.provider === "github") {
    const info = rec(requireOk(await call(remote, "GET", githubRepoPath(repo)), "GitHub repository lookup"));
    const name = str(info.full_name) ?? repo;
    const base = defaultBranch ?? str(info.default_branch) ?? "main";
    const refResponse = await call(remote, "GET", `${githubRepoPath(repo)}/git/ref/heads/${encodeRefPath(base)}`);
    const ref = rec(requireOk(refResponse, "GitHub default branch lookup"));
    const sha = str(rec(ref.object).sha);
    if (!sha) throw new GitUpstreamError("GitHub did not return the default branch head", "badResponse", refResponse.status);
    const created = await call(remote, "POST", `${githubRepoPath(repo)}/git/refs`, { ref: `refs/heads/${branch}`, sha });
    // 422 covers every validation failure, so check which one this is.
    if (created.status === 422 && /already exists/i.test(created.text)) return { existed: true, sha, repo: name };
    requireOk(created, "GitHub branch creation");
    return { existed: false, sha, repo: name };
  }
  const info = rec(requireOk(await call(remote, "GET", gitlabProjectPath(repo)), "GitLab project lookup"));
  const name = str(info.path_with_namespace) ?? repo;
  const base = defaultBranch ?? str(info.default_branch) ?? "main";
  const created = await call(remote, "POST", `${gitlabProjectPath(repo)}/repository/branches`, { branch, ref: base });
  if (created.status >= 400) {
    // GitLab takes the branch as one encoded segment, slashes included. Only a
    // branch that can be read back counts as existing; error wording varies.
    const head = await call(remote, "GET", `${gitlabProjectPath(repo)}/repository/branches/${encodeURIComponent(branch)}`);
    if (head.status === 200) return { existed: true, sha: str(rec(rec(head.json).commit).id), repo: name };
  }
  const body = rec(requireOk(created, "GitLab branch creation"));
  return { existed: false, sha: str(rec(body.commit).id), repo: name };
}

const MAX_LIST_PAGES = 3;

function nextPageHasItems(items: Rec[]): boolean {
  return items.length >= 100;
}

async function githubPulls(remote: GitRemote, repo: string, state: "open" | "closed", pages: number): Promise<RemotePullRequest[]> {
  const out: RemotePullRequest[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const response = await call(
      remote,
      "GET",
      `${githubRepoPath(repo)}/pulls?state=${state}&per_page=100&page=${page}&sort=updated&direction=desc`,
      undefined,
      LIST_MAX_BYTES,
    );
    const body = requireOk(response, "GitHub pull request list");
    const items = Array.isArray(body) ? body.map((entry) => rec(entry)) : [];
    for (const pr of items) {
      const number = num(pr.number);
      if (number === null) continue;
      const merged = str(pr.merged_at) !== null;
      const head = rec(pr.head);
      out.push({
        id: num(pr.id),
        number,
        title: str(pr.title) ?? `PR #${number}`,
        body: str(pr.body) ?? "",
        url: str(pr.html_url),
        state: merged ? "merged" : state === "closed" ? "closed" : pr.draft === true ? "draft" : "open",
        branch: str(head.ref),
        headSha: str(head.sha),
        author: str(rec(pr.user).login),
        updatedAt: str(pr.updated_at),
        mergeSha: merged ? str(pr.merge_commit_sha) : null,
      });
    }
    if (!nextPageHasItems(items)) break;
  }
  return out;
}

async function gitlabMrs(remote: GitRemote, repo: string, query: string, pages: number): Promise<RemotePullRequest[]> {
  const out: RemotePullRequest[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const response = await call(
      remote,
      "GET",
      `${gitlabProjectPath(repo)}/merge_requests?${query}&per_page=100&page=${page}`,
      undefined,
      LIST_MAX_BYTES,
    );
    const body = requireOk(response, "GitLab merge request list");
    const items = Array.isArray(body) ? body.map((entry) => rec(entry)) : [];
    for (const mr of items) {
      const iid = num(mr.iid);
      if (iid === null) continue;
      const rawState = str(mr.state);
      const state: RemotePullRequest["state"] =
        rawState === "merged"
          ? "merged"
          : rawState === "closed"
            ? "closed"
            : mr.draft === true || mr.work_in_progress === true
              ? "draft"
              : "open";
      out.push({
        id: num(mr.id),
        number: iid,
        title: str(mr.title) ?? `MR !${iid}`,
        body: str(mr.description) ?? "",
        url: str(mr.web_url),
        state,
        branch: str(mr.source_branch),
        headSha: str(mr.sha),
        author: str(rec(mr.author).username),
        updatedAt: str(mr.updated_at),
        mergeSha: state === "merged" ? (str(mr.merge_commit_sha) ?? str(mr.squash_commit_sha)) : null,
      });
    }
    if (!nextPageHasItems(items)) break;
  }
  return out;
}

/** Open PRs/MRs plus ones closed or merged in the last 30 days (backfill window). */
export async function listRemotePullRequests(remote: GitRemote, repo: string, now = new Date()): Promise<RemotePullRequest[]> {
  if (remote.provider === "github") {
    const open = await githubPulls(remote, repo, "open", MAX_LIST_PAGES);
    const recent = (await githubPulls(remote, repo, "closed", 2)).filter((pr) => {
      if (!pr.updatedAt) return false;
      return Date.parse(pr.updatedAt) >= now.getTime() - 30 * 24 * 60 * 60_000;
    });
    return [...open, ...recent];
  }
  const open = await gitlabMrs(remote, repo, "state=opened&order_by=updated_at&sort=desc", MAX_LIST_PAGES);
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60_000).toISOString();
  const merged = await gitlabMrs(remote, repo, `state=merged&updated_after=${encodeURIComponent(since)}&order_by=updated_at&sort=desc`, 2);
  const closed = await gitlabMrs(remote, repo, `state=closed&updated_after=${encodeURIComponent(since)}&order_by=updated_at&sort=desc`, 2);
  return [...open, ...merged, ...closed];
}

/** Posts the one-time ticket link comment on a PR/MR. Bodies never carry ticket titles. */
export async function postRemotePullRequestComment(remote: GitRemote, repo: string, number: number, body: string): Promise<void> {
  if (remote.provider === "github") {
    const response = await call(remote, "POST", `${githubRepoPath(repo)}/issues/${number}/comments`, { body });
    requireOk(response, "GitHub comment");
    return;
  }
  const response = await call(remote, "POST", `${gitlabProjectPath(repo)}/merge_requests/${number}/notes`, { body });
  requireOk(response, "GitLab comment");
}

export type RemoteRepository = { fullName: string; defaultBranch: string | null };

const MAX_REPOSITORY_PAGES = 5;

/** Repositories the connection can reach: the App installation's, or the token's projects. */
export async function listRemoteRepositories(remote: GitRemote): Promise<{ repositories: RemoteRepository[]; truncated: boolean }> {
  const github = remote.provider === "github";
  const repositories: RemoteRepository[] = [];
  let truncated = false;
  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    const path = github
      ? `/installation/repositories?per_page=100&page=${page}`
      : `/projects?membership=true&simple=true&order_by=path&sort=asc&per_page=100&page=${page}`;
    const body = requireOk(await call(remote, "GET", path, undefined, LIST_MAX_BYTES), "Repository list");
    const raw = github ? rec(body).repositories : body;
    const items = Array.isArray(raw) ? raw.map((entry) => rec(entry)) : [];
    for (const item of items) {
      const fullName = str(github ? item.full_name : item.path_with_namespace);
      if (fullName) repositories.push({ fullName, defaultBranch: str(item.default_branch) });
    }
    if (!nextPageHasItems(items)) break;
    truncated = page === MAX_REPOSITORY_PAGES;
  }
  return { repositories: repositories.sort((a, b) => a.fullName.localeCompare(b.fullName)), truncated };
}
