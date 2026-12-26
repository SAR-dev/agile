"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { localeCookie } from "@/i18n/config";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "./_result";

const localeSchema = z.object({ locale: z.enum(["en", "ja"]) });

/**
 * Pre-auth language toggle: writes the cookie only. Once signed in, the user's
 * stored setting (Account → Profile) wins over it.
 */
export async function setLocaleCookieAction(input: unknown): Promise<ActionResult<{ locale: "en" | "ja" }>> {
  return runAction(async () => {
    const data = localeSchema.parse(input);
    (await cookies()).set(localeCookie, data.locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/", "layout");
    return { locale: data.locale };
  });
}
