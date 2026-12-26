import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { runAction } from "@/app/actions/_result";
import { NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const state = vi.hoisted(() => ({ locale: "en" as "en" | "ja" }));

vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => {
    const catalog: Record<string, unknown> = state.locale === "ja" ? ja : en;
    const table = namespace.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);
    return (key: string, values?: Record<string, unknown>) => {
      const template = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], table);
      if (typeof template !== "string") return key;
      return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? `{${name}}`));
    };
  },
}));

beforeEach(() => {
  state.locale = "en";
});

describe("runAction error translation", () => {
  it("returns the Japanese catalog message for a keyed error", async () => {
    state.locale = "ja";
    const result = await runAction(async () => {
      throw new ValidationError({ key: "ai.notEnabled" });
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "validation", key: "ai.notEnabled", message: ja.errors.ai.notEnabled },
    });
  });

  it("returns the English default in the en locale", async () => {
    const result = await runAction(async () => {
      throw new NotFoundError({ key: "ai.notFound" });
    });
    expect(result).toMatchObject({ ok: false, error: { key: "ai.notFound", message: en.errors.ai.notFound } });
  });

  it("falls back to the plain message for a legacy un-keyed error", async () => {
    state.locale = "ja";
    const result = await runAction(async () => {
      throw new RateLimitError("Too many attempts");
    });
    expect(result).toMatchObject({ ok: false, error: { code: "rate_limited", message: "Too many attempts" } });
    if (!result.ok) expect(result.error.key).toBeUndefined();
  });

  it("maps Zod ticket codes to errors.validation.* and keeps the field map", async () => {
    state.locale = "ja";
    const schema = z.object({ name: z.string().min(3) });
    const result = await runAction(async () => schema.parse({ name: "x" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation");
    expect(result.error.key).toBe("validation.tooSmall");
    expect(result.error.fields?.name).toBe(ja.errors.validation.tooSmall);
    expect(result.error.message).toBe(ja.errors.invalidInput);
  });

  it("keeps a custom schema message as written instead of using it as a key", async () => {
    const schema = z.string().refine(() => false, { message: "Nope, not this one" });
    const result = await runAction(async () => schema.parse("x"));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.fields?.input).toBe("Nope, not this one");
  });
});
