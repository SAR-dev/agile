import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PersonProfile } from "@/components/people/person-profile";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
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
  const t = await getTranslations("account");
  return (
    <>
      <ShellBreadcrumb items={[person.workspaceName, person.name]} />
      <PageHeader
        icon={<UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6" />}
        title={person.name}
        meta={
          person.deactivatedAt !== null || person.jobTitle ? (
            <span className="flex items-center gap-2">
              {person.deactivatedAt !== null ? <Lozenge tone="danger">{t("deactivated")}</Lozenge> : null}
              {person.jobTitle}
            </span>
          ) : undefined
        }
        actions={
          person.id === ctx.userId ? (
            <Button asChild variant="secondary">
              <Link href="/account/profile">{t("editProfile")}</Link>
            </Button>
          ) : undefined
        }
      />
      <PageBody>
        <PersonProfile
          person={{ ...person, deactivated: person.deactivatedAt !== null }}
          localTime={localTime}
          timezone={timezone}
          framed={false}
        />
      </PageBody>
    </>
  );
}
