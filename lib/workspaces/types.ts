import type { invites, workspaces } from "@/db/schema/workspaces";
import type { Locale } from "@/i18n/config";
import type { WorkspaceRole } from "@/lib/permissions/can";

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type InviteRow = typeof invites.$inferSelect;
export type MemberRow = {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  role: WorkspaceRole;
  joinedAt: Date | null;
  deactivatedAt: Date | null;
};
export type SentInvite = {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: Date;
  /** The inviter's UI language, also stored on the invite for the email and first sign-in. */
  locale: Locale | null;
  /** Server only: goes into the invite email and nowhere else. Only the hash is stored. */
  token: string;
};
/** What a server action may send to the browser: never the token. */
export type InviteResult = Pick<SentInvite, "id" | "email" | "role" | "expiresAt"> & { emailed: boolean };
