import { SEED_EMAILS } from "@/db/seed-ids";
import { env } from "@/lib/env";

/**
 * Demo mode (internal demos only, off by default). The three roles the login page offers, each mapped
 * to a fixed seeded account (db/seed.ts): a workspace owner is project lead everywhere, a workspace
 * member is a project member on an unrestricted project, and the admin is a system admin.
 */
export const DEMO_ACCOUNTS = [
  { role: "system-admin", email: SEED_EMAILS.admin },
  { role: "project-admin", email: SEED_EMAILS.owner },
  { role: "project-member", email: SEED_EMAILS.member },
] as const;

export type DemoRole = (typeof DEMO_ACCOUNTS)[number]["role"];

export function isDemoMode(): boolean {
  return env.DEMO_MODE;
}

/** True for the three demo addresses only; every other address, including the seeded viewer, is not a demo account. */
export function isDemoEmail(email: string): boolean {
  const address = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.some((account) => account.email === address);
}

/** Demo sign-in applies only while the mode is on and only to a demo account. */
export function isDemoLogin(email: string): boolean {
  return isDemoMode() && isDemoEmail(email);
}
