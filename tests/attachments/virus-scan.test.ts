import * as net from "node:net";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { instanceSettings } from "@/db/schema/settings";
import { getVirusScanSettings, setVirusScanSettings } from "@/lib/admin/service";
import { getVirusScanStatus, invalidateVirusScanCache, scanBuffer, scanStream } from "@/lib/attachments/virus-scan";
import { ForbiddenError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));

/** Minimal fake clamd speaking INSTREAM + PING/VERSION on a random port. */
let server: net.Server;
let port = 0;
let mode: "clean" | "infected" | "silent" = "clean";

function handleSocket(socket: net.Socket) {
  let buffer = Buffer.alloc(0);
  let mode2: "unknown" | "instream" = "unknown";
  let payload = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (mode2 === "unknown") {
      if (buffer.includes("PING")) {
        socket.end("PONG\0");
        return;
      }
      if (buffer.includes("VERSION")) {
        socket.end("ClamAV 1.4.3/28000/Fake\0");
        return;
      }
      if (buffer.includes("INSTREAM")) {
        mode2 = "instream";
        buffer = buffer.subarray(buffer.indexOf("INSTREAM") + "INSTREAM".length + 1);
      } else {
        return;
      }
    }
    if (mode2 === "instream") {
      for (;;) {
        if (buffer.length < 4) break;
        const len = buffer.readUInt32BE(0);
        if (len === 0) {
          if (mode === "silent") return; // never answers: client must time out
          const infected = payload.includes("EVIL");
          socket.end(infected ? "stream: Win32.Evil.Gen-1 FOUND\0" : "stream: OK\0");
          return;
        }
        if (buffer.length < 4 + len) break;
        payload = Buffer.concat([payload, buffer.subarray(4, 4 + len)]);
        buffer = buffer.subarray(4 + len);
      }
    }
  });
  socket.on("error", () => undefined);
}

beforeAll(async () => {
  server = net.createServer(handleSocket);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  port = typeof address === "object" && address ? address.port : 0;
  vi.stubEnv("VIRUS_SCAN_HOST", "127.0.0.1");
  vi.stubEnv("VIRUS_SCAN_PORT", String(port));
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(async () => {
  mode = "clean";
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateVirusScanCache();
});

describe("scanStream/scanBuffer against a fake clamd", () => {
  const opts = () => ({ host: "127.0.0.1", port, timeoutMs: 5000 });

  it("reports clean streams", async () => {
    await expect(scanBuffer(Buffer.from("hello world"), opts())).resolves.toEqual({ status: "clean" });
    await expect(scanStream(Readable.from([Buffer.from("chunked"), Buffer.from("data")]), opts())).resolves.toEqual({ status: "clean" });
  });

  it("reports detections with their signature name", async () => {
    const result = await scanBuffer(Buffer.from("prefix EVIL suffix"), opts());
    expect(result).toEqual({ status: "infected", detection: "Win32.Evil.Gen-1" });
  });

  it("errors (not hangs) when the scanner never answers", async () => {
    mode = "silent";
    const result = await scanBuffer(Buffer.from("anything"), { ...opts(), timeoutMs: 300 });
    expect(result.status).toBe("error");
  });

  it("errors when nothing listens", async () => {
    const result = await scanBuffer(Buffer.from("x"), { host: "127.0.0.1", port: 1, timeoutMs: 1000 });
    expect(result.status).toBe("error");
  });

  it("status probe reads VERSION and reports PONG reachability", async () => {
    const status = await getVirusScanStatus();
    expect(status.reachable).toBe(true);
    expect(status.version).toContain("ClamAV");
  });
});

describe("virus scan settings service", () => {
  const ctxFor = (userId: string, systemRole: "admin" | "user"): Ctx =>
    ({ userId, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole }) as Ctx;

  it("defaults to disabled + fail-closed when never set", async () => {
    const admin = await createUser();
    const settings = await getVirusScanSettings(ctxFor(admin.id, "admin"));
    expect(settings).toEqual({ enabled: false, failClosed: true, timeoutMs: 120000 });
  });

  it("rejects non-admins on read and write", async () => {
    const user = await createUser();
    const ctx = ctxFor(user.id, "user");
    await expect(getVirusScanSettings(ctx)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setVirusScanSettings(ctx, { enabled: true, failClosed: true, timeoutMs: 5000 })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(instanceSettings)).toHaveLength(0);
  });

  it("persists settings an admin saves", async () => {
    const admin = await createUser();
    const ctx = ctxFor(admin.id, "admin");
    const saved = await setVirusScanSettings(ctx, { enabled: true, failClosed: false, timeoutMs: 30000 });
    expect(saved).toEqual({ enabled: true, failClosed: false, timeoutMs: 30000 });
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.key, "virus_scan"));
    expect(row?.value).toEqual(saved);
    await expect(getVirusScanSettings(ctx)).resolves.toEqual(saved);
  });
});
