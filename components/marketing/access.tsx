"use client";

import { Check, Mail, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLoop } from "./motion";
import { Container, SectionHeading } from "./sections";

const STEPS = ["invite", "accept", "signIn"] as const;
const CODE = [..."482071"];
const SECOND_CODE = [..."193506"];
/** Ticks: 0 invite, 1–6 emailed code, 7–12 two-factor code, 13 signed in. */
const LAST = CODE.length + SECOND_CODE.length + 1;

/** The sign-in story: the step list and the sketch beside it advance together. */
export function Access() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  const { ref, step } = useLoop(LAST, 350, 6);
  const current = step === 0 ? 0 : step <= CODE.length ? 1 : 2;
  const signedIn = step === LAST;

  const boxes = (digits: string[], offset: number, className: string) => (
    <div className="flex gap-1.5">
      {digits.map((digit, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed list of digits
          key={i}
          className={cn(
            "flex flex-1 items-center justify-center rounded-md border border-border font-mono transition-colors",
            step === offset + i + 1 && "border-primary bg-primary-subtle",
            className,
          )}
        >
          {step > offset + i ? digit : ""}
        </span>
      ))}
    </div>
  );

  return (
    <section id="access" aria-labelledby="access-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="grid gap-8 py-12 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-start md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="access-title" eyebrow={t("nav.access")} title={t("access.title")}>
            {t("access.description")}
          </SectionHeading>
          <ol className="flex flex-col gap-2">
            {STEPS.map((name, i) => (
              <li
                key={name}
                className={cn(
                  "flex gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors duration-300",
                  i === current && "border-primary bg-primary-subtle",
                )}
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-subtle font-mono text-xs font-medium text-primary-strong">
                  {i < current || signedIn ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
                </span>
                <span className="flex flex-col gap-0.5">
                  <h3 className="text-sm font-semibold">{t(`access.steps.${name}.title`)}</h3>
                  <p className="text-sm text-muted-foreground">{t(`access.steps.${name}.body`)}</p>
                </span>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/login">{ta("signIn")}</Link>
            </Button>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-4" aria-hidden="true" />
              {t("access.securityNote")}
            </span>
          </div>
        </div>
        <div ref={ref} aria-hidden="true" className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Mail className="size-3.5" />
            {t("access.preview.email")}
          </div>
          {boxes(CODE, 0, "h-9 bg-background text-sm")}
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" />
            {t("access.preview.twoFactor")}
          </div>
          {boxes(SECOND_CODE, CODE.length, "h-7 bg-muted text-xs")}
          <div
            className={cn(
              "mt-2 flex h-8 items-center justify-center gap-2 rounded-md bg-primary text-xs font-medium text-primary-foreground transition-transform",
              signedIn && "scale-105",
            )}
          >
            {signedIn ? <Check className="size-4" /> : null}
            {t("access.preview.submit")}
          </div>
        </div>
      </Container>
    </section>
  );
}
