import { describe, expect, it, vi } from "vitest";
import {
  createRemoteBranch,
  type GitRemote,
  listRemotePullRequests,
  listRemoteRepositories,
  postRemotePullRequestComment,
} from "@/lib/integrations/git-api";
import type { GitHttpClient, GitHttpRequest, GitHttpResponse } from "@/lib/integrations/http";

function response(status: number, json: unknown): GitHttpResponse {
  return { status, headers: {}, text: JSON.stringify(json), json };
}

function remote(http: GitHttpClient, provider: "github" | "gitlab" = "github"): GitRemote {
  return {
    provider,
    apiBase: provider === "github" ? "https://api.github.com" : "https://gitlab.example.test/api/v4",
    token: "token",
    allowPrivateNetwork: false,
    http,
  };
}

describe("git provider API", () => {
  it("creates a GitHub branch from the default branch head", async () => {
    const http = vi.fn(async (request: GitHttpRequest): Promise<GitHttpResponse> => {
      if (request.url.endsWith("/repos/acme/app")) return response(200, { full_name: "acme/app", default_branch: "main" });
      if (request.url.includes("/git/ref/heads/main")) return response(200, { object: { sha: "abc123" } });
      return response(201, { ref: "refs/heads/feature/ENG-1" });
    });
    const result = await createRemoteBranch(remote(http), "acme/app", "feature/ENG-1");
    expect(result).toEqual({ existed: false, sha: "abc123", repo: "acme/app" });
    expect(http.mock.calls[2]?.[0]?.body).toContain("abc123");
  });

  it("recognises an existing GitHub branch on 422", async () => {
    const http = vi.fn(async (request: GitHttpRequest): Promise<GitHttpResponse> => {
      if (request.url.endsWith("/repos/acme/app")) return response(200, { default_branch: "main" });
      if (request.url.includes("/git/ref/heads/main")) return response(200, { object: { sha: "abc123" } });
      return response(422, { message: "Reference already exists" });
    });
    expect(await createRemoteBranch(remote(http), "acme/app", "existing")).toEqual({
      existed: true,
      sha: "abc123",
      repo: "acme/app",
    });
  });

  it("creates a GitLab branch and returns its commit sha", async () => {
    const http = vi.fn(async (request: GitHttpRequest): Promise<GitHttpResponse> => {
      if (request.url.includes("/repository/branches") && request.method === "POST") {
        return response(201, { commit: { id: "def456" } });
      }
      return response(200, { path_with_namespace: "acme/app", default_branch: "main" });
    });
    expect(await createRemoteBranch(remote(http, "gitlab"), "acme/app", "feature/ENG-1")).toEqual({
      existed: false,
      sha: "def456",
      repo: "acme/app",
    });
  });

  it("lists pull requests and repositories, and posts a comment", async () => {
    const http = vi.fn(async (request: GitHttpRequest): Promise<GitHttpResponse> => {
      if (request.method === "POST") return response(201, { id: 9 });
      if (request.url.includes("/pulls?")) {
        return response(200, [
          { number: 7, title: "Fix", state: "open", head: { ref: "fix", sha: "abc" }, html_url: "https://example.test/7" },
        ]);
      }
      if (request.url.includes("/projects")) return response(200, [{ path_with_namespace: "acme/app", default_branch: "main" }]);
      return response(200, []);
    });
    const pulls = await listRemotePullRequests(remote(http), "acme/app");
    expect(pulls.some((pull) => pull.number === 7 && pull.title === "Fix")).toBe(true);
    expect((await listRemoteRepositories(remote(http, "gitlab"))).repositories).toEqual([{ fullName: "acme/app", defaultBranch: "main" }]);
    await expect(postRemotePullRequestComment(remote(http), "acme/app", 7, "Hello")).resolves.toBeUndefined();
  });
});
