import Link from "next/link";
import type * as React from "react";
import { ResetOnLeave } from "@/components/auth/reset-on-leave";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { BrandLogo } from "@/components/system/branding";
import { cn } from "@/lib/utils";

/**
 * On screens tall enough, pads the bottom by the height of the navbar (and any announcement banner),
 * so the card sits in the middle of the screen rather than of the space below them.
 */
const AUTH_CENTER = "[@media(min-height:40rem)]:pb-[calc(1.25rem+3.5rem+1px+var(--banner-height))]";

/** Full-page wrapper for public auth pages: one card, centered, on the page background. */
function AuthLayout({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-slot="auth-layout" className="flex min-h-[calc(100dvh-var(--banner-height))] flex-col bg-background">
      <SiteNavbar languageSwitcher />
      <main className={cn("flex flex-1 items-center justify-center p-5", AUTH_CENTER, className)}>
        <div className="flex w-full max-w-[380px] flex-col gap-4">
          <ResetOnLeave>{children}</ResetOnLeave>
        </div>
      </main>
    </div>
  );
}

/**
 * Single centered card used by login, 2FA and invite pages: app name, page title (the h1), optional description,
 * the form as children, and a small footer note ("Access is by invitation only").
 * There is deliberately no slot for a "Create account" link: registration is invitation only.
 */
function AuthCard({
  appName,
  title,
  description,
  footer,
  children,
  className,
}: {
  appName: string;
  title: string;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      data-slot="auth-card"
      className={cn("flex w-full max-w-[380px] flex-col gap-5 rounded-xl border border-border bg-card p-6", className)}
    >
      <header className="flex flex-col gap-4">
        <Link
          href="/"
          aria-label={appName}
          className="flex w-fit items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40 in-data-[slot=auth-layout]:hidden"
        >
          <BrandLogo />
          <span className="text-sm font-semibold">{appName}</span>
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </header>
      {children}
      {footer ? <footer className="border-t border-border pt-4 text-center text-xs text-muted-foreground">{footer}</footer> : null}
    </section>
  );
}

export { AUTH_CENTER, AuthCard, AuthLayout };
