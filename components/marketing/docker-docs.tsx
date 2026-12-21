import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type * as React from "react";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { Section } from "@/components/system/section";
import { CommandBlock } from "./command-block";
import {
  BRAND_APPLY,
  BRAND_ENV_LINES,
  LOCAL_RESET,
  LOCAL_START,
  LOCAL_STOP,
  RUN_LINES,
  SERVER_COMPOSE_DEFINITION,
  SERVER_STEPS,
  UPDATE_MIGRATE,
  UPDATE_STEPS,
} from "./run-commands";
import { Container } from "./sections";

const SECTIONS = ["stack", "quickstart", "server", "images", "env", "branding", "data", "updates", "trouble", "more"] as const;
const SERVICES = ["app", "worker", "caddy", "postgres", "rustfs", "mailpit"] as const;
const ENV_ROWS = ["database", "url", "domain", "secrets", "smtp", "storage", "publicStorage", "keys", "image", "branding"] as const;
const TROUBLE = ["localhost", "password", "image", "port", "https", "attachments", "mail", "worker", "stale", "branding"] as const;
/** Cards jump to the matching section of this page (the source repo may be private; this page is not). */
const GUIDES = [
  { id: "docker", href: "#server" },
  { id: "env", href: "#env" },
  { id: "runbook", href: "#updates" },
] as const;

function Para({ children }: { children: React.ReactNode }) {
  return <p className="max-w-[640px] text-sm leading-relaxed text-muted-foreground">{children}</p>;
}

function Warning({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div
      role="note"
      className="flex max-w-[640px] flex-col gap-1 rounded-lg border border-panel-warning-border bg-panel-warning-bg px-4 py-3 text-sm text-panel-warning-fg"
    >
      {title ? <p className="font-semibold">{title}</p> : null}
      <p>{children}</p>
    </div>
  );
}

function DefList({ children }: { children: React.ReactNode }) {
  return <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">{children}</dl>;
}

function DefRow({ term, mono, children }: { term: string; mono?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6">
      <dt className={mono ? "font-mono text-xs font-semibold break-words" : "text-sm font-semibold"}>{term}</dt>
      <dd className="flex flex-col gap-1 text-sm break-words text-muted-foreground">{children}</dd>
    </div>
  );
}

/** Public docs page for the Docker setup. Plain React sections: no markdown renderer, no motion. */
export async function DockerDocs({ signedIn }: { signedIn: boolean }) {
  const t = await getTranslations("dockerDocs");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteNavbar signedIn={signedIn} languageSwitcher />
      <main>
        <Container className="flex flex-col gap-10 py-10 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12 lg:py-14">
          <div className="flex flex-col gap-6 lg:sticky lg:top-6 lg:self-start">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 self-start rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t("back")}
            </Link>
            <nav aria-label={t("toc")} className="flex flex-col gap-2">
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("toc")}</p>
              <ul className="flex flex-col gap-1">
                {SECTIONS.map((id) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className="block rounded-md py-0.5 text-sm text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {t(`sections.${id}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="flex min-w-0 max-w-[760px] flex-col gap-10">
            <header className="flex flex-col gap-3">
              <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{t("hero.eyebrow")}</p>
              <h1 className="text-[28px] leading-[1.15] font-semibold tracking-tight md:text-[40px]">{t("hero.title")}</h1>
              <p className="max-w-[640px] text-base text-muted-foreground">{t("hero.intro")}</p>
            </header>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="stack"
              title={t("sections.stack")}
            >
              <Para>{t("stack.intro")}</Para>
              <DefList>
                {SERVICES.map((id) => (
                  <DefRow key={id} term={t(`stack.items.${id}.name`)} mono>
                    <span>{t(`stack.items.${id}.job`)}</span>
                    <span className="text-xs">
                      {t("stack.portsLabel")}: {t(`stack.items.${id}.ports`)}
                    </span>
                  </DefRow>
                ))}
              </DefList>
              <Para>{t("stack.volumes")}</Para>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="quickstart"
              title={t("sections.quickstart")}
            >
              <Para>{t("quickstart.intro")}</Para>
              <CommandBlock lines={RUN_LINES} label={t("quickstart.runLabel")} />
              <ol className="flex max-w-[640px] list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
                <li>{t("quickstart.steps.run")}</li>
                <li>{t("quickstart.steps.open")}</li>
                <li>{t("quickstart.steps.code")}</li>
              </ol>
              <Para>{t("quickstart.why")}</Para>
              <h3 className="mt-2 text-base font-semibold">{t("quickstart.manageTitle")}</h3>
              <CommandBlock lines={LOCAL_STOP} label={t("quickstart.stopLabel")} />
              <CommandBlock lines={LOCAL_START} label={t("quickstart.startLabel")} />
              <CommandBlock lines={LOCAL_RESET} label={t("quickstart.resetLabel")} />
              <Warning>{t("quickstart.resetWarning")}</Warning>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="server"
              title={t("sections.server")}
            >
              <Para>{t("server.intro")}</Para>
              <ol className="flex flex-col gap-8">
                {SERVER_STEPS.map((step, i) => (
                  <li key={step.id} className="flex flex-col gap-3">
                    <h3 className="text-base font-semibold">
                      <span className="mr-2 font-mono text-sm text-primary-strong">{i + 1}.</span>
                      {t(`server.steps.${step.id}.title`)}
                    </h3>
                    <Para>{t(`server.steps.${step.id}.body`)}</Para>
                    {step.blocks.map((block) => (
                      <CommandBlock key={block.label} lines={block.lines} label={t(`labels.${block.label}`)} />
                    ))}
                  </li>
                ))}
              </ol>
              <Warning>{t("server.warning")}</Warning>
              <Para>{t("server.admin")}</Para>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="images"
              title={t("sections.images")}
            >
              {(["ports", "image", "landing"] as const).map((id) => (
                <div key={id} className="flex flex-col gap-2">
                  <h3 className="text-base font-semibold">{t(`images.${id}.title`)}</h3>
                  <Para>{t(`images.${id}.body`)}</Para>
                </div>
              ))}
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="env"
              title={t("sections.env")}
            >
              <Para>{t("env.intro")}</Para>
              <Warning title={t("env.trapTitle")}>{t("env.trapBody")}</Warning>
              <CommandBlock lines={[SERVER_COMPOSE_DEFINITION]} label={t("labels.trap")} />
              <DefList>
                {ENV_ROWS.map((id) => (
                  <DefRow key={id} term={t(`env.rows.${id}.name`)} mono>
                    <span>{t(`env.rows.${id}.purpose`)}</span>
                    <span className="text-xs">
                      {t("env.serverLabel")}: {t(`env.rows.${id}.server`)}
                    </span>
                  </DefRow>
                ))}
              </DefList>
              <Para>{t("env.note")}</Para>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="branding"
              title={t("sections.branding")}
            >
              <Para>{t("branding.intro")}</Para>
              <ol className="flex max-w-[640px] list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
                <li>{t("branding.steps.env")}</li>
                <li>{t("branding.steps.logo")}</li>
                <li>{t("branding.steps.apply")}</li>
              </ol>
              <CommandBlock lines={BRAND_ENV_LINES} prompt={false} label={t("branding.envLabel")} />
              <CommandBlock lines={BRAND_APPLY} label={t("branding.folderLabel")} />
              <Para>{t("branding.note")}</Para>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="data"
              title={t("sections.data")}
            >
              <div className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">{t("data.volumes.title")}</h3>
                <Para>{t("data.volumes.body")}</Para>
              </div>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="updates"
              title={t("sections.updates")}
            >
              <Para>{t("updates.migrate")}</Para>
              <CommandBlock lines={UPDATE_MIGRATE} label={t("labels.migrateOnly")} />
              <CommandBlock lines={UPDATE_STEPS} label={t("updates.updateLabel")} />
              <Para>{t("updates.updateNote")}</Para>
              <Para>{t("updates.rollback")}</Para>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="trouble"
              title={t("sections.trouble")}
            >
              <Para>{t("trouble.intro")}</Para>
              <DefList>
                {TROUBLE.map((id) => (
                  <DefRow key={id} term={t(`trouble.items.${id}.symptom`)}>
                    <span>{t(`trouble.items.${id}.fix`)}</span>
                  </DefRow>
                ))}
              </DefList>
            </Section>

            <Section
              className="scroll-mt-4 gap-4 border-t border-border pt-8"
              titleClassName="text-xl font-semibold md:text-2xl"
              id="more"
              title={t("sections.more")}
            >
              <Para>{t("more.intro")}</Para>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {GUIDES.map(({ id, href }) => (
                  <li key={id}>
                    <a
                      href={href}
                      className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring/40 motion-safe:transition-colors"
                    >
                      <span className="text-sm font-semibold text-primary-strong">{t(`more.links.${id}.title`)}</span>
                      <span className="text-sm text-muted-foreground">{t(`more.links.${id}.body`)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </Container>
      </main>
    </div>
  );
}
