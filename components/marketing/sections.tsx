import { ArrowRightLeft, Container as ContainerIcon, DatabaseBackup, Languages, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArchitectureDiagram } from "./architecture-diagram";
import { CommandBlock } from "./command-block";
import { RICH } from "./highlight";
import { RUN_LINES } from "./run-commands";

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1120px] px-5", className)} {...props} />;
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex max-w-[640px] flex-col gap-2">
      <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{eyebrow}</p>
      <h2 id={id} className="text-xl font-semibold md:text-[28px] md:leading-tight">
        {title}
      </h2>
      {children ? <p className="text-base text-muted-foreground">{children}</p> : null}
    </div>
  );
}

type IconComponent = React.ComponentType<{ className?: string }>;

const GLANCE: { icon: IconComponent; key: "docker" | "languages" | "migrate" }[] = [
  { icon: ContainerIcon, key: "docker" },
  { icon: Languages, key: "languages" },
  { icon: ArrowRightLeft, key: "migrate" },
];

const SELF_HOSTING_ICONS: Record<(typeof SELF_HOSTING_KEYS)[number], IconComponent> = {
  docker: ContainerIcon,
  search: Search,
  backups: DatabaseBackup,
  edge: ShieldCheck,
};

const SELF_HOSTING_KEYS = ["docker", "search", "backups", "edge"] as const;

/** Three facts under the hero, so the value is clear before anyone scrolls. */
export function Glance() {
  const t = useTranslations("landing");
  return (
    <section className="border-b border-border bg-muted">
      <Container className="py-6">
        <ul className="grid gap-4 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
          {GLANCE.map(({ icon: Icon, key }) => (
            <li key={key} className="flex items-center gap-3 md:px-6 md:first:pl-0 md:last:pr-0">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-semibold">{t(`glance.${key}.title`)}</span>
                <span className="text-sm text-muted-foreground">{t(`glance.${key}.body`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

export function SelfHosting() {
  const t = useTranslations("landing");
  return (
    <section id="self-hosting" aria-labelledby="self-hosting-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid grid-cols-1 gap-8 py-12 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="self-hosting-title" eyebrow={t("nav.selfHosting")} title={t("selfHosting.title")}>
            {t.rich("selfHosting.description", RICH)}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {SELF_HOSTING_KEYS.map((key) => {
              const Icon = SELF_HOSTING_ICONS[key];
              return (
                <li key={key} className="group flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm">
                  <Icon
                    className="size-4 shrink-0 text-primary motion-safe:transition-transform motion-safe:group-hover:scale-125"
                    aria-hidden="true"
                  />
                  <span>{t(`selfHosting.items.${key}`)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <ArchitectureDiagram />
        <p className="text-sm text-muted-foreground md:col-span-2">{t("selfHosting.extras")}</p>
      </Container>
    </section>
  );
}

/** Last step before the footer: the command to run the app on your own machine, and the docs page for customizing it. */
export function RunLocally({ demo, contact }: { demo: boolean; contact: string }) {
  const t = useTranslations("landing");
  return (
    <section id="run-locally" aria-labelledby="run-locally-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-6 py-12 md:py-16">
        <SectionHeading id="run-locally-title" eyebrow={t("runLocally.eyebrow")} title={t("runLocally.title")}>
          {t.rich("runLocally.description", RICH)}
        </SectionHeading>
        <div className="max-w-[720px]">
          <CommandBlock
            lines={RUN_LINES}
            label={t("runLocally.commandLabel")}
            copyLabel={t("runLocally.copy")}
            copiedLabel={t("runLocally.copied")}
          />
        </div>
        <p className="max-w-[720px] text-sm text-muted-foreground">{t("runLocally.next")}</p>
        <div className="flex flex-wrap items-center gap-3">
          {demo ? (
            <Button asChild>
              <Link href="/login">{t("demo.cta")}</Link>
            </Button>
          ) : null}
          <Button asChild variant={demo ? "secondary" : "default"}>
            <a href={contact}>{t("hero.contact")}</a>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/docs/docker">{t("runLocally.docsCta")}</Link>
          </Button>
          <span className="text-xs text-muted-foreground">{t("runLocally.requirements")}</span>
        </div>
      </Container>
    </section>
  );
}

export { Container };
