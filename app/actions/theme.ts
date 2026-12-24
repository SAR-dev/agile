"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { THEME_CHOICES } from "@/lib/theme";
import { setThemeCookie } from "@/lib/theme/server";
import { runAction } from "./_result";

const themeSchema = z.object({ theme: z.enum(THEME_CHOICES) });

/** Pre-auth theme toggle: writes the cookie only. Once signed in, the stored setting wins. */
export async function setThemeCookieAction(input: unknown): Promise<ActionResult<{ theme: (typeof THEME_CHOICES)[number] }>> {
  return runAction(async () => {
    const data = themeSchema.parse(input);
    await setThemeCookie(data.theme);
    revalidatePath("/", "layout");
    return { theme: data.theme };
  });
}
