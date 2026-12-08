import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: [] as Array<{ url: string; init: RequestInit }>,
  status: 200,
}));

/** The worker is plain CommonJS: call its handler directly, without starting pg-boss. */
const { handleDigest } = require("../../worker.js") as {
  handleDigest: (jobs: Array<{ id: string; data: object }>) => Promise<void>;
};

beforeEach(() => {
  vi.stubEnv("APP_URL", "http://localhost:4000/");
  vi.stubEnv("AUTH_SECRET", "worker-test-secret");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  state.calls.length = 0;
  state.status = 200;
});

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      state.calls.push({ url, init });
      return {
        ok: state.status < 400,
        status: state.status,
        text: async () => "job failed",
        json: async () => ({ sent: 1 }),
      } as Response;
    }),
  );
}

describe("worker daily digest handler", () => {
  it("posts the job to the internal route with the shared secret", async () => {
    stubFetch();
    await handleDigest([{ id: "job-1", data: { at: "2026-12-08T08:00:00Z" } }]);

    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]?.url).toBe("http://localhost:4000/api/jobs/digest");
    expect(state.calls[0]?.init.method).toBe("POST");
    const headers = state.calls[0]?.init.headers as Record<string, string> | undefined;
    expect(headers?.authorization).toBe("Bearer worker-test-secret");
    expect(JSON.parse(String(state.calls[0]?.init.body))).toEqual({ at: "2026-12-08T08:00:00Z" });
  });

  it("throws on a failed response so pg-boss retries", async () => {
    stubFetch();
    state.status = 500;
    await expect(handleDigest([{ id: "job-1", data: {} }])).rejects.toThrow("notification.digest: 500 job failed");
  });
});
