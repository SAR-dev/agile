import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: [] as Array<{ url: string; init: RequestInit }>,
  status: 200,
}));

/** The worker is plain CommonJS: call its handler directly, without starting pg-boss. */
const { handleEmailCatchup } = require("../../worker.js") as {
  handleEmailCatchup: (jobs: Array<{ id: string; data: object }>) => Promise<void>;
};

beforeEach(() => {
  vi.stubEnv("APP_URL", "http://localhost:4000/");
  vi.stubEnv("JOB_SECRET", "worker-test-secret");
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
        json: async () => ({ handled: 0 }),
      } as Response;
    }),
  );
}

describe("worker email catch-up handler", () => {
  it("posts to the internal catch-up route with the job secret", async () => {
    stubFetch();
    await handleEmailCatchup([{ id: "job-9", data: {} }]);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]?.url).toBe("http://localhost:4000/api/jobs/email-catchup");
    const headers = state.calls[0]?.init.headers as Record<string, string> | undefined;
    expect(headers?.authorization).toBe("Bearer worker-test-secret");
  });

  it("throws on a failed response so pg-boss retries", async () => {
    stubFetch();
    state.status = 503;
    await expect(handleEmailCatchup([{ id: "job-9", data: {} }])).rejects.toThrow("email.catchup: 503 job failed");
  });
});
