/** Avatar rules shared by server and browser. No SVG: it can carry script. */
export const AVATAR_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

export type AvatarMime = keyof typeof AVATAR_TYPES;

/** Upload cap for a profile photo; independent of workspace attachment quotas. */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** The square size the crop step always produces. */
export const AVATAR_OUTPUT_SIZE = 512;

/** URL of an uploaded avatar; the version parameter changes with every upload. */
export function avatarSrc(userId: string, avatarKey: string | null | undefined): string | null {
  if (!avatarKey?.startsWith("avatars/")) return null;
  const file = avatarKey.slice(avatarKey.lastIndexOf("/") + 1);
  return `/api/users/${userId}/avatar?v=${encodeURIComponent(file)}`;
}

/** The `avatarUrl` field for a person row that carries its storage key (null when no photo). */
export function avatarUrlFor(user: { id: string; avatarKey?: string | null }): string | null {
  return avatarSrc(user.id, user.avatarKey);
}
