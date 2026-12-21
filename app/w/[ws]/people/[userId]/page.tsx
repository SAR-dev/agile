import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { PersonProfile } from "@/components/people/person-profile";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getCtx } from "@/lib/permissions/ctx";
import * as preferencesService from "@/lib/preferences/service";
import { getMemberProfile } from "@/lib/profile/member";

export const instant = false;

export default async function PersonPage({ params }: { params: Promise<{ ws: string; userId: string }> }) {
  const { ws, userId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const person = await getMemberProfile(ctx, ws, userId).catch(() => null);
  if (!person) notFound();

  // Preferences are read for the person shown, not the viewer.
  const { timezone } = await preferencesService.listPreferences({ ...ctx, userId: person.id });
  const locale = await getLocale();
  const localTime = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(
    new Date(),
  );
  return (
    <>
      <ShellBreadcrumb items={[person.workspaceName, person.name]} />
      <PersonProfile
        person={{ ...person, deactivated: person.deactivatedAt !== null }}
        localTime={localTime}
        timezone={timezone}
        editHref={person.id === ctx.userId ? "/account/profile" : undefined}
      />
    </>
  );
}
