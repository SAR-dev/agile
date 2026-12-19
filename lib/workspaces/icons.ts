/** Workspace icon rules shared by server and browser. */

/**
 * URL of an uploaded workspace icon. Uploaded keys live under
 * `workspace-icons/<workspaceId>/`, and the version parameter changes with every upload.
 * Returns null for presets and the initials fallback.
 */
export function uploadedWorkspaceIconSrc(workspaceId: string, iconKey: string | null | undefined): string | null {
  if (!iconKey?.startsWith("workspace-icons/")) return null;
  const file = iconKey.slice(iconKey.lastIndexOf("/") + 1);
  return `/api/workspaces/${workspaceId}/icon?v=${encodeURIComponent(file)}`;
}
