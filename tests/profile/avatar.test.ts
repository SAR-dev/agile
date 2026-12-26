import { describe, expect, it } from "vitest";
import { avatarSrc, avatarUrlFor } from "@/lib/profile/avatar";

describe("avatarSrc", () => {
  it("builds the avatar URL for an uploaded key", () => {
    expect(avatarSrc("u1", "avatars/u1/photo.png")).toBe("/api/users/u1/avatar?v=photo.png");
  });

  it("returns null for presets and missing keys", () => {
    expect(avatarSrc("u1", null)).toBeNull();
    expect(avatarSrc("u1", undefined)).toBeNull();
    expect(avatarSrc("u1", "preset:rocket")).toBeNull();
  });

  it("encodes the version", () => {
    expect(avatarSrc("u1", "avatars/u1/a b.png")).toBe("/api/users/u1/avatar?v=a%20b.png");
  });
});

describe("avatarUrlFor", () => {
  it("delegates to avatarSrc", () => {
    expect(avatarUrlFor({ id: "u1", avatarKey: "avatars/u1/photo.png" })).toBe("/api/users/u1/avatar?v=photo.png");
    expect(avatarUrlFor({ id: "u1" })).toBeNull();
  });
});
