import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";

/** lib/env.ts parses at import time, so each case stubs and re-imports. */
async function load(vars: Record<string, string> = {}) {
  vi.resetModules();
  for (const name of ["APP_NAME", "APP_TAGLINE", "APP_LOGO_URL", "APP_PRIMARY_COLOR"]) vi.stubEnv(name, vars[name] ?? "");
  vi.stubEnv("APP_URL", "https://app.example.com");
  vi.stubEnv("RUSTFS_PUBLIC_ENDPOINT", "https://files.example.com");
  return import("@/lib/branding");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("instance branding", () => {
  it("keeps the shipped defaults when unset", async () => {
    const branding = await load();
    expect(branding.getBranding()).toEqual({ appName: null, tagline: null, logoUrl: "/logo.svg", primaryColor: null });
    expect(branding.applyAppName(en, null)).toBe(en);
    expect(branding.brandTitle("Workspace")).toBe("Workspace");
  });

  it("reads and trims configured values", async () => {
    const branding = await load({ APP_NAME: "  Acme Work  ", APP_TAGLINE: "Ship it", APP_PRIMARY_COLOR: "#2563eb" });
    expect(branding.getBranding()).toMatchObject({ appName: "Acme Work", tagline: "Ship it", primaryColor: "#2563eb" });
    expect(branding.brandTitle("Workspace")).toBe("Acme Work · Ship it");
    expect(branding.brandDescription("Tickets and wiki")).toBe("Ship it");
  });

  it.each([
    ["APP_NAME", "x".repeat(41)],
    ["APP_NAME", "Ac\u0007me"],
    ["APP_TAGLINE", "x".repeat(121)],
    ["APP_PRIMARY_COLOR", "blue"],
    ["APP_PRIMARY_COLOR", "#fff"],
    ["APP_PRIMARY_COLOR", "#2563eb}body{display:none"],
  ])("rejects an invalid %s", async (name, value) => {
    await expect(load({ [name]: value })).rejects.toThrow(name);
  });

  it.each(["/branding/logo.svg", "https://app.example.com/a.png", "https://files.example.com/a.png"])("allows logo %s", async (url) => {
    expect((await load({ APP_LOGO_URL: url })).getBranding().logoUrl).toBe(url);
  });

  it.each([
    "//evil.example/a.png",
    "/\\evil.example/a.png",
    "https://evil.example/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AA==",
    "logo.png",
  ])("ignores logo %s", async (url) => {
    expect((await load({ APP_LOGO_URL: url })).getBranding().logoUrl).toBe("/logo.svg");
  });

  it("replaces appName in a copy, never in the catalog", async () => {
    const { applyAppName } = await load();
    const before = JSON.stringify(en);
    const out = applyAppName(en, "Acme");
    expect([out.common.appName, out.auth.appName, out.landing.appName]).toEqual(["Acme", "Acme", "Acme"]);
    expect(JSON.stringify(en)).toBe(before);
  });

  it.each(["Bob's {Team}", "<Acme>", "a'{'b", "O''Neil #1"])("formats the name %s literally", async (name) => {
    const { applyAppName } = await load();
    const t = createTranslator({ locale: "en", messages: applyAppName(en, name), namespace: "common" });
    expect(t("appName")).toBe(name);
  });
});
