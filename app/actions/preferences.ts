"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import * as service from "@/lib/preferences/service";
import { requireCtx, runAction } from "./_result";

const preferenceSchema = z.object({
  type: z.enum(["assigned", "mentioned", "replied", "commented", "status_changed", "page_commented"]),
  channel: z.enum(["inApp", "email"]),
  enabled: z.boolean(),
});
const digestSchema = z.object({ digest: z.enum(["off", "daily"]) });

export async function updateNotificationPreferenceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = preferenceSchema.parse(input);
    const ctx = await requireCtx();
    await service.updatePreference(ctx, data.type, data.channel, data.enabled);
    return null;
  });
}

export async function updateDigestAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = digestSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateDigest(ctx, data.digest);
    return null;
  });
}
