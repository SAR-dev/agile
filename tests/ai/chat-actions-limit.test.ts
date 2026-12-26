// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { listChatsAction, searchReferencesAction } from "@/app/actions/project-chat";
import { db } from "@/db/index";
import { rateLimits } from "@/db/schema/identity";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import { getCtx } from "@/lib/permissions/ctx";

vi.mock("@/lib/permissions/ctx", () => ({ getCtx: vi.fn() }));

describe("saved chat actions", () => {
  it.each([
    ["chatData", listChatsAction, {}],
    ["chatSearch", searchReferencesAction, { query: "" }],
  ] as const)("are rate limited per user (%s)", async (kind, action, extra) => {
    const userId = crypto.randomUUID();
    vi.mocked(getCtx).mockResolvedValue({ userId, memberships: new Map() } as never);
    await db.insert(rateLimits).values({ key: `ai:${kind}:user:${userId}`, count: AI_RATE_LIMITS[kind].limit, windowStart: new Date() });

    const result = await action({ ws: "demo", projectKey: "ENG", ...extra });
    expect(result).toMatchObject({ ok: false, error: { code: "rate_limited" } });
  });
});
