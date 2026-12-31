import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), revalidate: vi.fn(), ctx: vi.fn() }));
vi.mock("@/lib/preferences/service", () => ({ updateTimezone: mocks.save }));
vi.mock("@/lib/permissions/ctx", () => ({ getCtx: mocks.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

import { updateTimezoneAction } from "@/app/actions/preferences";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ctx.mockResolvedValue({ userId: "u1" });
});

describe("updateTimezoneAction", () => {
  it.each(["UTC", "Asia/Tokyo", "America/Argentina/Buenos_Aires", "Etc/GMT+9"])("saves %s for the session user", async (timezone) => {
    const result = await updateTimezoneAction({ timezone });
    expect(result).toEqual({ ok: true, data: { timezone } });
    expect(mocks.save).toHaveBeenCalledWith({ userId: "u1" }, timezone);
    expect(mocks.revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it.each(["", "Mars/Olympus", "+09:00", "Asia/Tokyo; drop"])("rejects %j", async (timezone) => {
    expect((await updateTimezoneAction({ timezone })).ok).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("needs a session", async () => {
    mocks.ctx.mockResolvedValue(null);
    expect((await updateTimezoneAction({ timezone: "Asia/Tokyo" })).ok).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
