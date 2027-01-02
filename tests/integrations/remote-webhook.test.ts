import { describe, expect, it, vi } from "vitest";
import type { GitRemote } from "@/lib/integrations/git-api";
import type { GitHttpRequest } from "@/lib/integrations/http";
import { ensureRemoteWebhook } from "@/lib/integrations/remote-webhook";

const receiverUrl = "https://agile.example.com/api/integrations/github";

function fake(provider: "github" | "gitlab", hooks: unknown[], postStatus = 201) {
  const calls: GitHttpRequest[] = [];
  const remote: GitRemote = {
    provider,
    apiBase: "https://git.example.com/api",
    token: "t",
    allowPrivateNetwork: false,
    http: async (request) => {
      calls.push(request);
      const status = request.method === "GET" ? 200 : postStatus;
      return { status, headers: {}, text: "", json: request.method === "GET" ? hooks : {} };
    },
  };
  return { remote, calls };
}

const options = () => ({ receiverUrl, liveEndpointIds: ["e1"], endpoint: vi.fn(async () => ({ id: "e1", secret: "s3cret" })) });

describe("ensureRemoteWebhook", () => {
  it("creates a signed GitHub hook", async () => {
    const { remote, calls } = fake("github", []);
    expect(await ensureRemoteWebhook(remote, "acme/app", options())).toBe("created");
    expect(calls[1]?.url).toBe("https://git.example.com/api/repos/acme/app/hooks");
    expect(JSON.parse(calls[1]?.body ?? "{}").config).toMatchObject({ url: `${receiverUrl}?source=e1`, secret: "s3cret" });
  });

  it("creates a GitLab hook with the secret token", async () => {
    const { remote, calls } = fake("gitlab", []);
    expect(await ensureRemoteWebhook(remote, "group/app", options())).toBe("created");
    expect(calls[1]?.url).toBe("https://git.example.com/api/projects/group%2Fapp/hooks");
    expect(JSON.parse(calls[1]?.body ?? "{}")).toMatchObject({ token: "s3cret", merge_requests_events: true });
  });

  it.each([
    ["exists", `${receiverUrl}?source=e1`],
    ["manual", receiverUrl],
  ])("reports %s without creating anything", async (status, url) => {
    const { remote, calls } = fake("github", [{ config: { url } }]);
    const opts = options();
    expect(await ensureRemoteWebhook(remote, "acme/app", opts)).toBe(status);
    expect(calls).toHaveLength(1);
    expect(opts.endpoint).not.toHaveBeenCalled();
  });

  it("throws with the host's status when creation is refused", async () => {
    const { remote } = fake("github", [], 403);
    await expect(ensureRemoteWebhook(remote, "acme/app", options())).rejects.toMatchObject({ status: 403 });
  });
});
