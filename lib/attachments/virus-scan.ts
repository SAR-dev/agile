import * as net from "node:net";
import type { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { instanceSettings } from "@/db/schema/settings";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Virus scanning for uploads, via ClamAV's INSTREAM protocol over TCP.
 * Policy (enabled/fail-closed/timeout) is an instance setting edited by
 * system admins; host/port and the master kill-switch are env-only so the
 * admin plane can never aim the scanner at arbitrary endpoints.
 */
export const VIRUS_SCAN_KEY = "virus_scan";

export const virusScanSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  failClosed: z.boolean().default(true),
  timeoutMs: z.number().int().min(1000).max(600000).default(120000),
});
export type VirusScanSettings = z.infer<typeof virusScanSettingsSchema>;

export const DEFAULT_VIRUS_SCAN_SETTINGS: VirusScanSettings = virusScanSettingsSchema.parse({});

const CACHE_TTL_MS = 30_000;
let cache: { settings: VirusScanSettings; expiresAt: number } | null = null;

/** Drop the in-process cache (called after an admin saves new settings). */
export function invalidateVirusScanCache(): void {
  cache = null;
}

/** Stored scan policy (defaults when the row is absent or invalid). */
export async function getVirusScanSettings(): Promise<VirusScanSettings> {
  if (cache && cache.expiresAt > Date.now()) return cache.settings;
  const [row] = await db
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, VIRUS_SCAN_KEY))
    .limit(1);
  let settings = DEFAULT_VIRUS_SCAN_SETTINGS;
  if (row) {
    const parsed = virusScanSettingsSchema.safeParse(row.value);
    if (parsed.success) {
      settings = parsed.data;
    } else {
      logger.warn({ err: parsed.error }, "stored virus scan settings are invalid; using defaults");
    }
  }
  cache = { settings, expiresAt: Date.now() + CACHE_TTL_MS };
  return settings;
}

/** Effective on/off: the env master switch gates the admin setting. */
export async function virusScanEffective(): Promise<VirusScanSettings & { active: boolean }> {
  const settings = await getVirusScanSettings();
  // Read the master switch dynamically so tests can stub it after env import.
  const raw = process.env.VIRUS_SCAN_ENABLED;
  const master = raw === undefined ? env.VIRUS_SCAN_ENABLED : raw === "1" || raw.toLowerCase() === "true";
  return { ...settings, active: settings.enabled && master };
}

export type ScanResult = { status: "clean" } | { status: "infected"; detection: string } | { status: "error"; message: string };

function parseScanResponse(text: string): ScanResult {
  const line = text.replace(/\0/g, "").trim().split("\n").filter(Boolean).at(-1) ?? "";
  if (line.endsWith("OK")) return { status: "clean" };
  const found = /:\s*(.+?)\s+FOUND$/.exec(line);
  if (found?.[1]) return { status: "infected", detection: found[1] };
  return { status: "error", message: line || "empty scanner response" };
}

/**
 * Streams bytes to clamd via INSTREAM (4-byte length-prefixed chunks).
 * The socket closes without a terminator on timeout/error so clamd aborts.
 */
export async function scanStream(stream: Readable, opts: { host: string; port: number; timeoutMs: number }): Promise<ScanResult> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (result: ScanResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      stream.destroy();
      resolve(result);
    };
    socket.setTimeout(opts.timeoutMs);
    socket.once("timeout", () => finish({ status: "error", message: "scanner timeout" }));
    socket.once("error", (error) => finish({ status: "error", message: error.message }));
    let response = "";
    socket.on("data", (chunk: Buffer) => {
      response += chunk.toString("utf8");
    });
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      void (async () => {
        try {
          for await (const part of stream) {
            const buf = Buffer.isBuffer(part) ? part : Buffer.from(part as Uint8Array);
            if (buf.length === 0) continue;
            const header = Buffer.alloc(4);
            header.writeUInt32BE(buf.length, 0);
            if (!socket.write(Buffer.concat([header, buf]))) {
              await new Promise<void>((done) => socket.once("drain", done));
            }
            if (settled) return;
          }
          if (!settled) {
            socket.write(Buffer.alloc(4));
            socket.end();
          }
        } catch (error) {
          finish({ status: "error", message: error instanceof Error ? error.message : "stream read failed" });
        }
      })();
    });
    socket.once("end", () => finish(parseScanResponse(response)));
    socket.once("close", () => finish(parseScanResponse(response)));
    socket.connect(opts.port, opts.host);
  });
}

/** Scans an in-memory buffer (small files only — icons). */
export async function scanBuffer(bytes: Buffer, opts: { host: string; port: number; timeoutMs: number }): Promise<ScanResult> {
  const { Readable: NodeReadable } = await import("node:stream");
  return scanStream(NodeReadable.from([bytes]), opts);
}

/** Scanner coordinates from the environment (never from admin settings). */
export function virusScanTarget(): { host: string; port: number } {
  // Read at call time so tests can point the scanner at a fake clamd.
  const port = Number.parseInt(process.env.VIRUS_SCAN_PORT ?? "", 10);
  return {
    host: process.env.VIRUS_SCAN_HOST || env.VIRUS_SCAN_HOST,
    port: Number.isFinite(port) && port > 0 ? port : env.VIRUS_SCAN_PORT,
  };
}

export type VirusScanStatus = { reachable: boolean; version: string | null };

/** Cheap liveness/version probe for the admin panel (2s budget, never throws). */
export async function getVirusScanStatus(): Promise<VirusScanStatus> {
  const { host, port } = virusScanTarget();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (status: VirusScanStatus) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(status);
    };
    socket.setTimeout(2000);
    socket.once("timeout", () => finish({ reachable: false, version: null }));
    socket.once("error", () => finish({ reachable: false, version: null }));
    let response = "";
    socket.on("data", (chunk: Buffer) => {
      response += chunk.toString("utf8");
    });
    const finishFromResponse = () => {
      const version = response.replace(/\0/g, "").trim();
      finish({ reachable: version.length > 0, version: version || null });
    };
    socket.once("end", finishFromResponse);
    socket.once("close", finishFromResponse);
    socket.once("connect", () => {
      socket.write("zVERSION\0");
      socket.end();
    });
    socket.connect(port, host);
  });
}
