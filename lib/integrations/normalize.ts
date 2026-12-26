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

export type CheckOutcome = "passed" | "failed" | "skipped";

/** One CI result for one commit; matched to dev links by that commit, never by name alone. */
export type CheckResult = {
  sha: string;
  /** Stable per check, so a rerun replaces its earlier result and other checks keep theirs. */
  name: string;
  outcome: CheckOutcome;
  /** Branch the run belongs to, when the provider says. */
  branch?: string;
  /** The sha is not the PR/MR head (GitLab merged results): match by MR, skip the staleness test. */
  syntheticSha?: boolean;
};

export type NormalizedEvent = {
  provider: IntegrationProvider;
  action: string;
  devLinks: NormalizedDevLink[];
  /** Ticket keys for events without dev links (e.g. checks_failed, G6). */
  ticketKeys: string[];
  /** Set for CI results. `devLinks` then only name the PRs/MRs the result belongs to. */
  check?: CheckResult;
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
  const merged = bool(pr.merged) || Boolean(str(pr.merged_at));
  const state = prState({ merged, state: str(pr.state), draft: bool(pr.draft) });
  const number = num(pr.number);
  const externalId = num(pr.id) !== null ? String(pr.id) : number !== null ? `${str(repository.full_name) ?? provider}#${number}` : null;
  if (!externalId) return null;
  const trail: Trail = { branches: [str(head.ref)], texts: [str(pr.title), str(pr.body)] };
  // Only the delivery that performs the merge is "merged"; later events on a
  // merged PR (labels, edits, comments) must not fire the automation again.
  const newCommits = action === "opened" || action === "synchronize" || action === "synchronized";
  const headSha = str(head.sha);
  const mappedAction =
    action === "ready_for_review"
      ? "ready"
      : action === "closed"
        ? merged
          ? "merged"
          : "closed"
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
        // Only new commits reset checks. The upsert also compares `headSha`,
        // which catches commits pushed while the PR was closed.
        detail: {
          number: number ?? undefined,
          branch: str(head.ref) ?? undefined,
          author: str(user.login) ?? undefined,
          ...(headSha ? { headSha } : {}),
          ...(newCommits ? { checks: "pending" } : {}),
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
          // No check has run yet: null keeps any result already recorded.
          state: null,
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
  const headSha = str(rec(attrs.last_commit).id);
  // `oldrev` is only sent when an update carries new commits.
  const newCommits = rawAction === "open" || Boolean(str(attrs.oldrev));
  const changes = rec(payload.changes);
  const draftChange = rec(changes.draft ?? changes.work_in_progress);
  const draftCleared = draftChange.previous === true && draftChange.current === false;
  const action =
    rawAction === "merge"
      ? "merged"
      : draftCleared
        ? "ready"
        : rawAction === "open" || rawAction === "reopen"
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
          ...(headSha ? { headSha } : {}),
          ...(newCommits ? { checks: "pending" } : {}),
        },
      },
      trail,
    ),
  };
}

const OUTCOMES: Record<string, CheckOutcome> = {
  success: "passed",
  passed: "passed",
  failure: "failed",
  failed: "failed",
  error: "failed",
  timed_out: "failed",
  startup_failure: "failed",
  neutral: "skipped",
  skipped: "skipped",
};

/** Null for results that say nothing yet (pending, running, cancelled, warning). */
const outcomeOf = (value: unknown): CheckOutcome | null => OUTCOMES[str(value) ?? ""] ?? null;

/**
 * A CI event. Without a commit sha only a failure is useful (it can still
 * fire automations by ticket key); a pass has no link it could safely clear.
 */
function checkEvent(
  provider: IntegrationProvider,
  check: Omit<CheckResult, "sha"> & { sha: string | null },
  trail: Trail,
  devLinks: NormalizedDevLink[] = [],
): NormalizedEvent | null {
  const ticketKeys = keysFor(trail);
  if (!check.sha && (check.outcome !== "failed" || ticketKeys.length === 0)) return null;
  return {
    provider,
    action: check.outcome === "failed" ? "checks_failed" : "checks_passed",
    ticketKeys,
    devLinks,
    ...(check.sha ? { check: { ...check, sha: check.sha } } : {}),
  };
}

/**
 * GitHub `check_run` results. Real payloads list pull requests with head
 * refs only (no title/body), so the suite's head branch is read as well.
 */
function checkRun(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const run = rec(payload.check_run);
  const outcome = outcomeOf(run.conclusion);
  if (str(payload.action) !== "completed" || !outcome) return null;
  const suite = rec(run.check_suite);
  const headBranch = str(suite.head_branch);
  const branches: (string | null)[] = [];
  const texts: (string | null)[] = [];
  const repository = rec(payload.repository);
  const repoName = str(repository.full_name) ?? provider;
  const devLinks: NormalizedDevLink[] = [];
  for (const pr of arr(run.pull_requests)) {
    const head = rec(pr.head);
    branches.push(str(head.ref));
    texts.push(str(pr.title), str(pr.body));
    // These only name the PR (state: null keeps its state). PRs without an
    // id/number cannot be matched to the link a `pull_request` event created.
    const number = num(pr.number);
    const externalId = num(pr.id) !== null ? String(num(pr.id)) : number !== null ? `${repoName}#${number}` : null;
    if (!externalId) continue;
    devLinks.push(
      ...linksForKeys(
        {
          kind: "pr",
          externalId,
          title: str(pr.title) ?? (number !== null ? `PR #${number}` : externalId),
          url: str(pr.html_url),
          state: null,
          detail: { number: number ?? undefined, branch: str(head.ref) ?? undefined, checks: outcome },
        },
        { branches: [str(head.ref)], texts: [str(pr.title), str(pr.body)] },
      ),
    );
  }
  branches.push(headBranch);
  // Job names repeat across workflows, so the app and suite are part of the identity.
  const name = [str(rec(run.app).slug), num(suite.id), str(run.name) ?? "check"].filter((part) => part !== null).join(":");
  return checkEvent(
    provider,
    { sha: str(run.head_sha) ?? str(suite.head_sha), name, outcome, ...(headBranch ? { branch: headBranch } : {}) },
    { branches, texts },
    devLinks,
  );
}

/** GitHub commit `status`: keys come from the branches the commit heads and its message. */
function commitStatus(provider: IntegrationProvider, payload: Rec): NormalizedEvent | null {
  const outcome = outcomeOf(payload.state);
  if (!outcome) return null;
  const branches = arr(payload.branches).map((branch) => str(branch.name));
  const commit = rec(payload.commit);
  return checkEvent(
    provider,
    { sha: str(payload.sha), name: `status:${str(payload.context) ?? "default"}`, outcome },
    { branches, texts: [str(rec(commit.commit).message)] },
  );
}

/** GitLab `pipeline` events: the pipeline's overall result. */
function gitlabPipeline(payload: Rec): NormalizedEvent | null {
  const attrs = rec(payload.object_attributes);
  const outcome = outcomeOf(attrs.status);
  if (!outcome) return null;
  const mr = rec(payload.merge_request);
  const project = rec(payload.project);
  const iid = num(mr.iid);
  const ref = str(attrs.ref);
  const sourceBranch = str(mr.source_branch);
  // MR pipelines report "refs/merge-requests/N/…"; tag pipelines report the tag.
  const branch = sourceBranch ?? (ref && !ref.startsWith("refs/") && !bool(attrs.tag) ? ref : null);
  const devLinks =
    iid === null
      ? []
      : linksForKeys(
          {
            kind: "mr",
            externalId: `${str(project.path_with_namespace) ?? "gitlab"}:${iid}`,
            title: str(mr.title) ?? `MR !${iid}`,
            url: str(mr.url),
            state: null,
            detail: { number: iid, branch: sourceBranch ?? undefined, checks: outcome },
          },
          { branches: [sourceBranch], texts: [str(mr.title)] },
        );
  return checkEvent(
    "gitlab",
    {
      sha: str(attrs.sha),
      name: `pipeline:${str(attrs.source) ?? "default"}`,
      outcome,
      ...(branch ? { branch } : {}),
      ...(ref && /^refs\/merge-requests\/\d+\/(merge|train)$/.test(ref) ? { syntheticSha: true } : {}),
    },
    { branches: [branch], texts: [str(mr.title), str(rec(payload.commit).message)] },
    devLinks,
  );
}

/** Normalizes one provider delivery; null when the shape carries nothing linkable. */
export function normalizeEvent(provider: IntegrationProvider, payload: unknown): NormalizedEvent | null {
  const body = rec(payload);
  switch (provider) {
    case "github": {
      if (body.pull_request) return githubStylePr(provider, body);
      if (body.check_run) return checkRun(provider, body);
      if (typeof body.state === "string" && Array.isArray(body.branches)) return commitStatus(provider, body);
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
      if (str(body.object_kind) === "pipeline") return gitlabPipeline(body);
      return null;
    }
    case "generic":
      return null;
  }
}
