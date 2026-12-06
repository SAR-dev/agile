import type * as React from "react";
import { cn } from "@/lib/utils";

/** Full-page wrapper for public auth pages: one card, centered, on the page background. */
function AuthLayout({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <main data-slot="auth-layout" className={cn("flex min-h-screen items-center justify-center bg-background p-5", className)}>
      {children}
    </main>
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
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
          >
            {appName.trim().charAt(0).toUpperCase()}
          </span>
          <span className="text-sm font-semibold">{appName}</span>
        </div>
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
