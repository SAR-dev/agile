import { extractBranchKeys, extractTicketKeys, MAX_KEYS_PER_OBJECT } from "@/lib/devlinks/keys";
import type { DevLinkKind, DevLinkState } from "@/lib/devlinks/service";
import type { IntegrationProvider } from "./providers";

/**
 * Provider payload normalization (G2): turns GitHub/GitLab/Gitea/Forgejo
 * deliveries into dev-link writes + ticket keys. Pure and defensive —
 * payloads are untrusted JSON, so every read goes through typed helpers
 * and unknown shapes normalize to null (the receiver still answers 200).
 */
export type NormalizedDevLink = {
  kind: DevLinkKind;
  externalId: string;
  ticketKey: string;
  title: string;
  url: string | null;
  /** Null = detail-only update: keep the existing link state (checks-failed events carry no PR state). */
  state: DevLinkState | null;
  detail: Record<string, unknown>;
};

export type NormalizedEvent = {
  provider: IntegrationProvider;
  action: string;
  devLinks: NormalizedDevLink[];
  /** Ticket keys for events without dev links (e.g. checks_failed, G6). */
  ticketKeys: string[];
};

type Rec = Record<string, unknown>;

const rec = (value: unknown): Rec => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : {});
const str = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const arr = (value: unknown): Rec[] => (Array.isArray(value) ? value.map((entry) => rec(entry)) : []);
const bool = (value: unknown): boolean => value === true;

type Trail = { branches?: readonly (string | null | undefined)[]; texts?: readonly (string | null | undefined)[] };

/** Keys from branch names (case-insensitive) first, then strict keys from titles/bodies/messages. */
function keysFor(trail: Trail): string[] {
  return [...new Set([...extractBranchKeys(trail.branches ?? []), ...extractTicketKeys(trail.texts ?? [])])].slice(0, MAX_KEYS_PER_OBJECT);
}

function linksForKeys(base: Omit<NormalizedDevLink, "ticketKey">, trail: Trail): NormalizedDevLink[] {
  return keysFor(trail).map((ticketKey) => ({ ...base, ticketKey }));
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
  const trail: Trail = { branches: [str(head.ref)], texts: [str(pr.title), str(pr.body)] };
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
    ticketKeys: keysFor(trail),
    devLinks: linksForKeys(
      {
        kind: "pr",
        externalId,
        title: str(pr.title) ?? `PR #${number ?? ""}`,
        url: str(pr.html_url),
        state,
        // A fresh PR event supersedes any earlier checks-failed detail (the
        // upsert merges detail, so an explicit "pending" clears the badge).
        detail: {
          number: number ?? undefined,
          branch: str(head.ref) ?? undefined,
          author: str(user.login) ?? undefined,
          checks: "pending",
        },
      },
      trail,
    ),
  };
}

const ZERO_SHA = /^0+$/;

/** Branch name from a push (`refs/heads/x`) or a create event (bare name + `ref_type: "branch"`). */
function branchFromRef(payload: Rec): string | null {
  const ref = str(payload.ref);
  if (!ref) return null;
  if (ref.startsWith("refs/heads/")) return ref.slice("refs/heads/".length) || null;
  if (ref.startsWith("refs/")) return null;
  return str(payload.ref_type) === "branch" ? ref : null;
}

function repoIdentity(payload: Rec): { name: string | null; webUrl: string | null } {
  const repository = rec(payload.repository);
  const project = rec(payload.project);
  return {
    name: str(repository.full_name) ?? str(project.path_with_namespace),
    webUrl: str(repository.html_url) ?? str(project.web_url),
  };
}

function branchUrl(provider: IntegrationProvider, webUrl: string | null, branch: string): string | null {
  if (!webUrl) return null;
  const path = branch.split("/").map(encodeURIComponent).join("/");
  if (provider === "gitlab") return `${webUrl}/-/tree/${path}`;
  if (provider === "gitea" || provider === "forgejo") return `${webUrl}/src/branch/${path}`;
  return `${webUrl}/tree/${path}`;
}

/**
 * Push and branch-create deliveries. The pushed branch is linked from its
 * name whenever that names an ticket key (GitLab has no create event, and
 * commit messages often omit the key), alongside any commits that name one.
 */
function pushEvent(provider: IntegrationProvider, payload: Rec, fromCreateEvent: boolean): NormalizedEvent | null {
  if (bool(payload.deleted) || ZERO_SHA.test(str(payload.after) ?? "")) return null;
  const branch = branchFromRef(payload);
  const repo = repoIdentity(payload);
  const links: NormalizedDevLink[] = [];
  if (branch) {
    links.push(
      ...linksForKeys(
        {
          kind: "branch",
          externalId: `${repo.name ?? provider}:${branch}`,
          title: branch,
          url: branchUrl(provider, repo.webUrl, branch),
          state: "active",
          detail: { branch },
        },
        { branches: [branch] },
      ),
    );
  }
  for (const commit of arr(payload.commits)) {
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
        { texts: [message] },
      ),
    );
  }
  if (links.length === 0) return null;
  return {
    provider,
    action: fromCreateEvent ? "created" : "push",
    ticketKeys: [...new Set(links.map((link) => link.ticketKey))],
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
  const changes = rec(payload.changes);
  const draftChange = rec(changes.draft ?? changes.work_in_progress);
  const draftCleared = draftChange.previous === true && draftChange.current === false;
  const action = merged
    ? "merged"
    : draftCleared
      ? "ready"
      : rawAction === "open"
        ? "opened"
        : rawAction === "close"
          ? "closed"
          : rawAction === "update"
            ? "synchronized"
            : rawAction;
  const trail: Trail = { branches: [str(attrs.source_branch)], texts: [title, str(attrs.description)] };
  const webUrl = str(attrs.url) ?? (str(project.web_url) ? `${project.web_url}/-/merge_requests/${iid}` : null);
  const user = rec(payload.user);
  return {
    provider: "gitlab",
    action,
    ticketKeys: keysFor(trail),
    devLinks: linksForKeys(
      {
        kind: "mr",
        externalId,
        title,
        url: webUrl,
        state,
        detail: {
          number: iid,
          branch: str(attrs.source_branch) ?? undefined,
          author: str(user.username) ?? undefined,
          checks: "pending",
        },
      },
      trail,
    ),
  };
}

function failedChecks(provider: IntegrationProvider, trail: Trail): NormalizedEvent | null {
  const ticketKeys = keysFor(trail);
  if (ticketKeys.length === 0) return null;
  return { provider, action: "checks_failed", ticketKeys, devLinks: [] };
}

/**
 * GitHub `check_run` failures. Real payloads list pull requests with head
 * refs only (no title/body), so the suite's head branch is read as well.
 */
function checkRunFailed(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const check = rec(payload.check_run);
  if (str(payload.action) !== "completed" || str(check.conclusion) !== "failure") return null;
  const branches: (string | null)[] = [];
  const texts: (string | null)[] = [];
  const repository = rec(payload.repository);
  const repoName = str(repository.full_name) ?? provider;
  const devLinks: NormalizedDevLink[] = [];
  for (const pr of arr(check.pull_requests)) {
    const head = rec(pr.head);
    branches.push(str(head.ref));
    texts.push(str(pr.title), str(pr.body));
    // A failed suite says nothing about the PR's own state, so this is a
    // detail-only update (state: null): the existing open/merged state and
    // title survive, and the panel derives its "Checks failed" badge from
    // `detail.checks`. PRs without an id/number cannot be matched to the
    // link a `pull_request` event created, so they only contribute keys.
    const number = num(pr.number);
    const externalId = num(pr.id) !== null ? String(num(pr.id)) : number !== null ? `${repoName}#${number}` : null;
    if (!externalId) continue;
    const trail: Trail = { branches: [str(head.ref)], texts: [str(pr.title), str(pr.body)] };
    devLinks.push(
      ...linksForKeys(
        {
          kind: "pr",
          externalId,
          title: str(pr.title) ?? (number !== null ? `PR #${number}` : externalId),
          url: str(pr.html_url),
          state: null,
          detail: { number: number ?? undefined, branch: str(head.ref) ?? undefined, checks: "failed" },
        },
        trail,
      ),
    );
  }
  branches.push(str(rec(check.check_suite).head_branch));
  const base = failedChecks(provider, { branches, texts });
  if (!base) return null;
  return { ...base, devLinks };
}

/** GitHub commit `status` failures: keys come from the branches the commit heads and its message. */
function commitStatusFailed(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const state = str(payload.state);
  if (state !== "failure" && state !== "error") return null;
  return failedChecks(provider, {
    branches: arr(payload.branches).map((branch) => str(branch.name)),
    texts: [str(rec(rec(payload.commit).commit).message)],
  });
}

/** Normalizes one provider delivery; null when the shape carries nothing linkable. */
export function normalizeEvent(provider: IntegrationProvider, payload: unknown): NormalizedEvent | null {
  const body = rec(payload);
  switch (provider) {
    case "github": {
      if (body.pull_request) return githubStylePr(provider, body);
      if (body.check_run) return checkRunFailed(provider, body);
      if (typeof body.state === "string" && Array.isArray(body.branches)) return commitStatusFailed(provider, body);
      if (Array.isArray(body.commits)) return pushEvent(provider, body, false);
      if (str(body.ref_type) === "branch") return pushEvent(provider, body, true);
      return null;
    }
    case "gitea":
    case "forgejo": {
      if (body.pull_request) return githubStylePr(provider, body);
      if (Array.isArray(body.commits) || body.head_commit) {
        const commits = Array.isArray(body.commits) ? body : { ...body, commits: body.head_commit ? [body.head_commit] : [] };
        return pushEvent(provider, commits, false);
      }
      if (str(body.ref_type) === "branch") return pushEvent(provider, body, true);
      return null;
    }
    case "gitlab": {
      if (str(body.object_kind) === "merge_request") return gitlabMr(body);
      if (str(body.object_kind) === "push") return pushEvent(provider, body, false);
      return null;
    }
    case "generic":
      return null;
  }
}
