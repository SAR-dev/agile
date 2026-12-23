import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { RICH } from "./highlight";

/** Demo-mode prompts for the landing page. Rendered only while DEMO_MODE is on: the server page decides. */

/** The demo roles are picked on the login page, so every prompt leads there. */
export const DEMO_HREF = "/login";

const ROLES = ["systemAdmin", "projectAdmin", "projectMember"] as const;

/** A strip above the header, so the demo is the first thing a visitor learns about. */
export function DemoStrip() {
  const t = useTranslations("landing");
  return (
    <aside aria-label={t("demo.cta")} className="border-b border-border bg-primary-subtle">
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-5 py-2 text-sm">
        <p>{t.rich("demo.strip", RICH)}</p>
        <Link
          href={DEMO_HREF}
          className="inline-flex items-center gap-1 rounded-md font-semibold text-primary-strong outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {t("demo.cta")}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}

/** The closing invitation, after a visitor has read the page: what each role gets to see. */
export function DemoInvite() {
  const t = useTranslations("landing");
  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-4 border-b border-border bg-muted">
      <div className="mx-auto flex w-full max-w-[720px] flex-col items-center gap-4 px-5 py-12 text-center md:py-16">
        <h2 id="demo-title" className="text-xl font-semibold md:text-[28px] md:leading-tight">
          {t("demo.title")}
        </h2>
        <p className="text-base text-muted-foreground">{t.rich("demo.description", RICH)}</p>
        <ul className="flex flex-col gap-2 text-left text-sm">
          {ROLES.map((role) => (
            <li key={role} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t(`demo.roles.${role}`)}</span>
            </li>
          ))}
        </ul>
        <Button asChild>
          <Link href={DEMO_HREF}>{t("demo.cta")}</Link>
        </Button>
        <p className="text-xs text-muted-foreground">{t("demo.note")}</p>
      </div>
    </section>
  );
}
