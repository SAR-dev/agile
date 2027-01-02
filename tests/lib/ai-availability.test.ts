import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";

const settings = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/ai/settings-service", () => settings);

import { canUseAiChat } from "@/lib/ai/availability";
import { buildSubjectContext } from "@/lib/ai/subject-context";

const pageContext = vi.hoisted(() => ({ buildPageContext: vi.fn(), buildTicketContext: vi.fn() }));
vi.mock("@/lib/ai/page-context", () => ({ buildPageContext: pageContext.buildPageContext }));
vi.mock("@/lib/ai/ticket-context", () => ({ buildTicketContext: pageContext.buildTicketContext }));

const ctx = (role: "owner" | "member" | undefined): Ctx => ({
  userId: "u1",
  memberships: role ? new Map([["w1", role]]) : new Map(),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("canUseAiChat", () => {
  it("fails closed when the caller has no workspace membership", async () => {
    expect(await canUseAiChat(ctx(undefined), "w1")).toBe(false);
    expect(settings.getSettings).not.toHaveBeenCalled();
  });

  it("fails closed when settings are missing, disabled or unreadable", async () => {
    settings.getSettings.mockResolvedValueOnce(null).mockResolvedValueOnce({ enabled: false }).mockRejectedValueOnce(new Error("db down"));
    expect(await canUseAiChat(ctx("member"), "w1")).toBe(false);
    expect(await canUseAiChat(ctx("member"), "w1")).toBe(false);
    expect(await canUseAiChat(ctx("member"), "w1")).toBe(false);
  });

  it("allows a workspace member when AI is enabled for the workspace", async () => {
    settings.getSettings.mockResolvedValue({ enabled: true });
    expect(await canUseAiChat(ctx("owner"), "w1")).toBe(true);
    expect(settings.getSettings).toHaveBeenCalledWith("w1");
  });
});

describe("buildSubjectContext", () => {
  it("dispatches by subject kind with the given cap", () => {
    const scope = { workspaceId: "w1" } as never;
    pageContext.buildPageContext.mockReturnValue("page-context");
    pageContext.buildTicketContext.mockReturnValue("ticket-context");
    expect(buildSubjectContext(scope, { kind: "page", id: "p1" }, 10)).toBe("page-context");
    expect(pageContext.buildPageContext).toHaveBeenCalledWith(scope, "p1", 10);
    expect(buildSubjectContext(scope, { kind: "ticket", id: "t1" })).toBe("ticket-context");
    expect(pageContext.buildTicketContext).toHaveBeenCalledWith(scope, "t1", undefined);
  });
});
