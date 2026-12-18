import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginCode } from "@/app/api/auth/login-code/route";
import { db } from "@/db/index";
import { loginCodes, rateLimits, users } from "@/db/schema/identity";
import { SEED_EMAILS } from "@/db/seed-ids";
import { requestDemoLoginCode, requestLoginCode, verifyLoginCode } from "@/lib/auth/codes";
import { DEMO_ACCOUNTS, isDemoEmail, isDemoLogin, isDemoMode } from "@/lib/auth/demo";
import { env } from "@/lib/env";
import { RateLimitError } from "@/lib/errors";
import { setNow } from "@/lib/time";
import { createActiveUser, randomEmail, resetAuthDb } from "./helpers";

const sent = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("@/lib/email", () => ({
  sendLoginCodeEmail: (...args: unknown[]) => {
    sent.calls.push(args);
    return Promise.resolve();
  },
  sendInviteEmail: () => Promise.resolve(),
  sendTestEmail: () => Promise.resolve(),
}));

const OWNER = SEED_EMAILS.owner;
const MEMBER = SEED_EMAILS.member;
const ADMIN = SEED_EMAILS.admin;

function request(body: unknown) {
  return new Request(`${env.APP_URL}/api/auth/login-code`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_URL },
    body: JSON.stringify(body),
  });
}

describe("demo mode", () => {
  beforeEach(async () => {
    sent.calls.length = 0;
    await resetAuthDb();
    setNow(new Date());
    env.DEMO_MODE = false;
  });

  afterEach(() => {
    setNow(null);
    env.DEMO_MODE = false;
  });

  describe("accounts and flag", () => {
    it("is off by default", () => {
      expect(isDemoMode()).toBe(false);
    });

    it("offers exactly the admin, owner and member seed accounts", () => {
      expect(DEMO_ACCOUNTS.map((account) => account.email)).toEqual([ADMIN, OWNER, MEMBER]);
      expect(DEMO_ACCOUNTS.map((account) => account.role)).toEqual(["system-admin", "project-admin", "project-member"]);
    });

    it("recognizes demo addresses regardless of case and whitespace, and nothing else", () => {
      expect(isDemoEmail(" Owner@Example.Test ")).toBe(true);
      expect(isDemoEmail(SEED_EMAILS.viewer)).toBe(false);
      expect(isDemoEmail("someone@example.test")).toBe(false);
    });

    it("applies only while the flag is on", () => {
      expect(isDemoLogin(OWNER)).toBe(false);
      env.DEMO_MODE = true;
      expect(isDemoLogin(OWNER)).toBe(true);
      expect(isDemoLogin("someone@example.test")).toBe(false);
    });
  });

  describe("requestDemoLoginCode", () => {
    it("returns null and writes nothing while demo mode is off", async () => {
      await createActiveUser(OWNER);
      expect(await requestDemoLoginCode(OWNER, "203.0.113.20")).toBeNull();
      expect(await db.select().from(loginCodes)).toHaveLength(0);
    });

    it("returns null for an address that is not a demo account", async () => {
      env.DEMO_MODE = true;
      const { user } = await createActiveUser();
      expect(await requestDemoLoginCode(user.email, "203.0.113.21")).toBeNull();
      expect(await db.select().from(loginCodes)).toHaveLength(0);
    });

    it("returns null when the demo account is not seeded", async () => {
      env.DEMO_MODE = true;
      expect(await requestDemoLoginCode(OWNER, "203.0.113.22")).toBeNull();
    });

    it("returns a code that signs in the demo account, sends no email, and accepts the system admin without a membership", async () => {
      env.DEMO_MODE = true;
      const { user } = await createActiveUser(OWNER);
      const code = await requestDemoLoginCode(OWNER, "203.0.113.23");
      expect(code).toMatch(/^\d{6}$/);
      expect(sent.calls).toHaveLength(0);
      expect(await verifyLoginCode(OWNER, code ?? "", "203.0.113.23")).toEqual({ ok: true, userId: user.id, mfaPending: false });

      const [admin] = await db.insert(users).values({ email: ADMIN, name: "Demo Admin", systemRole: "admin" }).returning();
      const adminCode = await requestDemoLoginCode(ADMIN, "203.0.113.23");
      expect(await verifyLoginCode(ADMIN, adminCode ?? "", "203.0.113.23")).toMatchObject({ ok: true, userId: admin?.id });
    });

    it("skips the resend cooldown and the request rate limits", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(MEMBER);
      for (let attempt = 0; attempt < 8; attempt++) {
        expect(await requestDemoLoginCode(MEMBER, "203.0.113.24")).toMatch(/^\d{6}$/);
      }
      expect(await db.select().from(rateLimits).where(like(rateLimits.key, "login:%"))).toHaveLength(0);
    });

    it("keeps earlier codes valid so two people can pick the same account at once", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(MEMBER);
      const first = await requestDemoLoginCode(MEMBER, "203.0.113.25");
      const second = await requestDemoLoginCode(MEMBER, "203.0.113.26");
      expect(first).not.toBe(second);
      expect(await verifyLoginCode(MEMBER, first ?? "", "203.0.113.25")).toMatchObject({ ok: true });
      expect(await verifyLoginCode(MEMBER, second ?? "", "203.0.113.26")).toMatchObject({ ok: true });
    });

    it("never accepts a code twice", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(MEMBER);
      const code = await requestDemoLoginCode(MEMBER, "203.0.113.27");
      expect(await verifyLoginCode(MEMBER, code ?? "", "203.0.113.27")).toMatchObject({ ok: true });
      expect(await verifyLoginCode(MEMBER, code ?? "", "203.0.113.27")).toMatchObject({ ok: false });
    });

    it("rejects a wrong code for a demo account", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(MEMBER);
      const code = (await requestDemoLoginCode(MEMBER, "203.0.113.28")) ?? "";
      const wrong = code === "000000" ? "000001" : "000000";
      expect(await verifyLoginCode(MEMBER, wrong, "203.0.113.28")).toMatchObject({ ok: false });
    });
  });

  describe("verify rate limit", () => {
    it("does not limit verifying a demo account from one IP", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(MEMBER);
      for (let attempt = 0; attempt < 12; attempt++) {
        expect(await verifyLoginCode(MEMBER, "000000", "203.0.113.30")).toMatchObject({ ok: false });
      }
      const code = await requestDemoLoginCode(MEMBER, "203.0.113.30");
      expect(await verifyLoginCode(MEMBER, code ?? "", "203.0.113.30")).toMatchObject({ ok: true });
    });

    it("still limits other accounts while demo mode is on, and every account while it is off", async () => {
      const { user } = await createActiveUser();
      env.DEMO_MODE = true;
      for (let attempt = 0; attempt < 10; attempt++) await verifyLoginCode(user.email, "000000", "203.0.113.31");
      await expect(verifyLoginCode(user.email, "000000", "203.0.113.31")).rejects.toBeInstanceOf(RateLimitError);

      env.DEMO_MODE = false;
      await createActiveUser(MEMBER);
      for (let attempt = 0; attempt < 10; attempt++) await verifyLoginCode(MEMBER, "000000", "203.0.113.32");
      await expect(verifyLoginCode(MEMBER, "000000", "203.0.113.32")).rejects.toBeInstanceOf(RateLimitError);
    });

    it("still uses only the newest code for an ordinary account", async () => {
      const { user } = await createActiveUser();
      await requestLoginCode(user.email, "203.0.113.33");
      const rows = await db.select().from(loginCodes).where(eq(loginCodes.email, user.email));
      expect(rows).toHaveLength(1);
    });
  });

  describe("POST /api/auth/login-code", () => {
    it("returns the code for a demo account in demo mode, without sending mail", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(OWNER);
      const response = await loginCode(request({ email: OWNER }));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.data.demoCode).toMatch(/^\d{6}$/);
      // The nested copy is what the client's postJson hands back.
      expect(body.data.data.demoCode).toBe(body.data.demoCode);
      expect(sent.calls).toHaveLength(0);
    });

    it("answers a repeated demo request with a fresh code instead of the cooldown", async () => {
      env.DEMO_MODE = true;
      await createActiveUser(OWNER);
      const first = await (await loginCode(request({ email: OWNER }))).json();
      const second = await (await loginCode(request({ email: OWNER }))).json();
      expect(second.data.demoCode).toMatch(/^\d{6}$/);
      expect(second.data.demoCode).not.toBe(first.data.demoCode);
    });

    it("never returns a code while demo mode is off, and still sends the normal email", async () => {
      await createActiveUser(OWNER);
      const response = await loginCode(request({ email: OWNER }));
      const body = await response.json();
      expect(JSON.stringify(body)).not.toContain("demoCode");
      expect(sent.calls).toHaveLength(1);
    });

    it("never returns a code for another address in demo mode", async () => {
      env.DEMO_MODE = true;
      const { user } = await createActiveUser();
      const body = await (await loginCode(request({ email: user.email }))).json();
      expect(JSON.stringify(body)).not.toContain("demoCode");
      expect(sent.calls).toHaveLength(1);
    });

    it("answers like a normal request when the demo account is not seeded", async () => {
      env.DEMO_MODE = true;
      const body = await (await loginCode(request({ email: OWNER }))).json();
      expect(JSON.stringify(body)).not.toContain("demoCode");
    });

    it("keeps the same generic answer for unknown addresses", async () => {
      env.DEMO_MODE = true;
      const response = await loginCode(request({ email: randomEmail("nobody") }));
      expect(response.status).toBe(200);
      expect(JSON.stringify(await response.json())).not.toContain("demoCode");
    });
  });
});
