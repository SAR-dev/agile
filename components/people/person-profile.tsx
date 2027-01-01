import { Clock, Link2, Mail, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { isWebLink } from "@/lib/profile/details";

type PersonProfileData = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  jobTitle?: string | null;
  bio?: string | null;
  team?: string | null;
  location?: string | null;
  skills: string[];
  links: string[];
  deactivated?: boolean;
};

type PersonProfileProps = {
  person: PersonProfileData;
  /** The person's current time, already formatted in the viewer's language. */
  localTime: string;
  timezone: string;
  /** Set on your own profile only. */
  editHref?: string;
  /**
   * Draws the centred 4xl frame with its own identity header (showcase).
   * The people page passes `false` and supplies the standard PageHeader/PageBody.
   */
  framed?: boolean;
};

function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-sm break-words">{children}</dd>
      </div>
    </div>
  );
}

/** A colleague's profile: identity on top, then what they wrote about themselves beside how to reach them. */
function PersonProfile({ person, localTime, timezone, editHref, framed = true }: PersonProfileProps) {
  const t = useTranslations("account");
  const links = person.links.filter(isWebLink);
  const card = "rounded-lg border border-border bg-card p-4";

  return (
    <div data-slot="person-profile" className={framed ? "mx-auto flex w-full max-w-4xl flex-col gap-4 p-5" : "flex flex-col gap-4"}>
      {framed ? (
        <header className={`${card} flex flex-wrap items-center gap-4`}>
          <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-16 shrink-0 text-xl" />
          <div className="min-w-0 flex-1 basis-40">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold break-words">{person.name}</h1>
              {person.deactivated ? <Lozenge tone="danger">{t("deactivated")}</Lozenge> : null}
            </div>
            {person.jobTitle ? <p className="text-sm break-words text-muted-foreground">{person.jobTitle}</p> : null}
          </div>
          {editHref ? (
            <Button asChild variant="secondary">
              <Link href={editHref}>{t("editProfile")}</Link>
            </Button>
          ) : null}
        </header>
      ) : null}

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
        <section className={`${card} flex min-w-0 flex-col gap-4`}>
          <h2 className="text-base font-semibold">{t("about")}</h2>
          {person.bio ? <p className="text-sm break-words whitespace-pre-line">{person.bio}</p> : null}
          {person.skills.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs text-muted-foreground">{t("skills")}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {person.skills.map((skill) => (
                  <li key={skill} className="max-w-full rounded-full bg-secondary px-2.5 py-1 text-xs break-words text-neutral-strong">
                    {skill}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {!person.bio && person.skills.length === 0 ? <EmptyState title={t("noAbout")} className="py-8" /> : null}
        </section>

        <section className={`${card} flex min-w-0 flex-col gap-3`}>
          <h2 className="text-base font-semibold">{t("details")}</h2>
          <dl className="flex flex-col divide-y divide-border">
            <Detail icon={<Mail />} label={t("email")}>
              <a className="break-all text-primary hover:underline" href={`mailto:${person.email}`}>
                {person.email}
              </a>
            </Detail>
            {person.team ? (
              <Detail icon={<Users />} label={t("team")}>
                {person.team}
              </Detail>
            ) : null}
            {person.location ? (
              <Detail icon={<MapPin />} label={t("location")}>
                {person.location}
              </Detail>
            ) : null}
            <Detail icon={<Clock />} label={t("localTime")}>
              {localTime}
              <span className="block text-xs text-muted-foreground">{timezone}</span>
            </Detail>
            {links.length > 0 ? (
              <Detail icon={<Link2 />} label={t("links")}>
                <ul className="flex flex-col gap-1">
                  {links.map((link) => (
                    <li key={link}>
                      <a href={link} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">
                        {link}
                      </a>
                    </li>
                  ))}
                </ul>
              </Detail>
            ) : null}
          </dl>
        </section>
      </div>
    </div>
  );
}

export type { PersonProfileData, PersonProfileProps };
export { PersonProfile };
