import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { getCtx } from "@/lib/permissions/ctx";
import * as preferencesService from "@/lib/preferences/service";
import { isWebLink } from "@/lib/profile/details";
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
  const [t, locale] = await Promise.all([getTranslations("account"), getLocale()]);
  const localTime = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(
    new Date(),
  );
  const facts = [
    {
      label: t("email"),
      value: (
        <a className="text-primary hover:underline" href={`mailto:${person.email}`}>
          {person.email}
        </a>
      ),
    },
    { label: t("team"), value: person.team },
    { label: t("location"), value: person.location },
    { label: t("localTime"), value: `${localTime} (${timezone})` },
  ].filter((fact) => fact.value);

  return (
    <>
      <ShellBreadcrumb items={[person.workspaceName, person.name]} />
      <div className="flex max-w-2xl flex-col gap-6 p-5">
        <header className="flex flex-wrap items-center gap-4">
          <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-20 text-xl" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold break-words">{person.name}</h1>
            {person.jobTitle ? <p className="text-muted-foreground">{person.jobTitle}</p> : null}
            {person.deactivatedAt ? <p className="text-sm text-destructive">{t("deactivated")}</p> : null}
          </div>
          {person.id === ctx.userId ? (
            <Button asChild variant="secondary">
              <Link href="/account/profile">{t("editProfile")}</Link>
            </Button>
          ) : null}
        </header>
        {person.bio ? <p className="text-sm break-words whitespace-pre-line">{person.bio}</p> : null}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {person.skills.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">{t("skills")}</h2>
            <ul className="flex flex-wrap gap-1.5">
              {person.skills.map((skill) => (
                <li key={skill} className="rounded-full bg-muted px-2.5 py-1 text-xs">
                  {skill}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {person.links.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">{t("links")}</h2>
            <ul className="flex flex-col gap-1 text-sm">
              {person.links.filter(isWebLink).map((link) => (
                <li key={link}>
                  <a href={link} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
