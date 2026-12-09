import { describe, expect, it } from "vitest";
import { decryptAiKey, encryptAiKey } from "@/lib/ai/secret";
import { decryptSecret, encryptSecret } from "@/lib/auth/crypto";
import { decryptWithKey, encryptWithKey } from "@/lib/crypto/secret-box";
import { ValidationError } from "@/lib/errors";

describe("secret box", () => {
  it("round-trips with a key and optional AAD", () => {
    const stored = encryptWithKey("value", "key-material", "workspace:one");
    expect(stored.split(".")).toHaveLength(3);
    expect(decryptWithKey(stored, "key-material", "workspace:one")).toBe("value");
    expect(decryptWithKey(encryptWithKey("plain", "key-material"), "key-material")).toBe("plain");
  });

  it("fails with the wrong key or the wrong AAD", () => {
    const stored = encryptWithKey("value", "key-material", "workspace:one");
    expect(() => decryptWithKey(stored, "other-key", "workspace:one")).toThrow();
    expect(() => decryptWithKey(stored, "key-material", "workspace:two")).toThrow();
  });

  it("rejects malformed ciphertext", () => {
    expect(() => decryptWithKey("not-a-secret", "key-material")).toThrow("Invalid encrypted secret");
  });
});

describe("AI key", () => {
  it("round-trips per workspace and refuses another workspace", () => {
    const stored = encryptAiKey("sk-test", "workspace-one");
    expect(decryptAiKey(stored, "workspace-one")).toBe("sk-test");
    expect(() => decryptAiKey(stored, "workspace-two")).toThrow(ValidationError);
  });

  it("maps a broken ciphertext to a validation error without leaking it", () => {
    try {
      decryptAiKey("not-a-secret", "workspace-one");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toBe("The stored AI key cannot be decrypted. Enter it again.");
      expect((error as Error).message).not.toContain("not-a-secret");
    }
  });
});

describe("TOTP secrets", () => {
  it("keep the existing three-part format", () => {
    const stored = encryptSecret("totp-secret");
    expect(stored.split(".")).toHaveLength(3);
    expect(decryptSecret(stored)).toBe("totp-secret");
  });
});
