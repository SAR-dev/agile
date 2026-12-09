"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import type { ActionResult } from "@/lib/action-result";
import * as service from "@/lib/preferences/service";
import { now } from "@/lib/time";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const preferenceSchema = z.object({
  type: z.enum(["assigned", "mentioned", "replied", "commented", "status_changed", "page_commented"]),
  channel: z.enum(["inApp", "email"]),
  enabled: z.boolean(),
});
const digestSchema = z.object({ digest: z.enum(["off", "daily"]) });
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .regex(/^(UTC|[A-Za-z_]+\/[A-Za-z_+-]+)$/, "Invalid timezone"),
});

export async function updateProfileAction(input: unknown): Promise<ActionResult<{ name: string; timezone: string }>> {
  return runAction(async () => {
    const data = profileSchema.parse(input);
    const ctx = await requireCtx();
    await db.update(users).set({ name: data.name, updatedAt: now() }).where(eq(users.id, ctx.userId));
    await db
      .insert(userSettings)
      .values({ userId: ctx.userId, timezone: data.timezone })
      .onConflictDoUpdate({ target: userSettings.userId, set: { timezone: data.timezone } });
    refreshWorkspacePages();
    return { name: data.name, timezone: data.timezone };
  });
}

export async function updateNotificationPreferenceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = preferenceSchema.parse(input);
    const ctx = await requireCtx();
    await service.updatePreference(ctx, data.type, data.channel, data.enabled);
    revalidatePath("/account/notifications");
    return null;
  });
}

export async function updateDigestAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = digestSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateDigest(ctx, data.digest);
    revalidatePath("/account/notifications");
    return null;
  });
}
