import Image from "next/image";
import Link from "next/link";
import type * as React from "react";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { cn } from "@/lib/utils";

/** Full-page wrapper for public auth pages: one card, centered, on the page background. */
function AuthLayout({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-slot="auth-layout" className="flex min-h-screen flex-col bg-background">
      <SiteNavbar languageSwitcher />
      <main className={cn("flex flex-1 items-center justify-center p-5", className)}>
        <div className="flex w-full max-w-[380px] flex-col gap-4">{children}</div>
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
          <Image src="/logo.svg" alt="" aria-hidden="true" width={24} height={24} className="size-6" />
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

export { AuthCard, AuthLayout };
