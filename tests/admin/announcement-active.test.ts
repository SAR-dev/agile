import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/announcements/active/route";
import { db } from "@/db/index";
import { announcements } from "@/db/schema/announcements";

const { getCtx } = vi.hoisted(() => ({ getCtx: vi.fn() }));
vi.mock("@/lib/permissions/ctx", () => ({ getCtx }));

const read = async () => ((await (await GET()).json()) as { announcements: { message: string }[] }).announcements;

describe("active announcements", () => {
  afterEach(async () => {
    await db.delete(announcements);
  });

  it("returns every live one, newest first, and none to a signed-out visitor", async () => {
    await db.delete(announcements);
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    await db.insert(announcements).values([
      { message: "older", createdAt: at(-10), startsAt: at(-10) },
      { message: "newer", createdAt: at(-5), startsAt: at(-5) },
      { message: "off", active: false, startsAt: at(-5) },
      { message: "ended", startsAt: at(-5), endsAt: at(-1) },
    ]);

    getCtx.mockResolvedValue({ userId: "someone" });
    expect((await read()).map((row) => row.message)).toEqual(["newer", "older"]);

    getCtx.mockResolvedValue(null);
    expect(await read()).toEqual([]);
  });
});
