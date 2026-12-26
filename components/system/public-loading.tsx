import { getTranslations } from "next-intl/server";
import type * as React from "react";
import { AUTH_CENTER } from "@/components/auth/auth-card";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Loading frame for public pages (landing, sign-in, invite, showcase, docs, workspace picker). The
 * brand-only navbar is already on screen while the page streams, so the page does not pop in under
 * a blank header. `centered` places the content in the middle, like the auth pages.
 */
export async function PublicLoading({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  const t = await getTranslations("common");
  return (
    <div className="flex min-h-[calc(100dvh-var(--banner-height))] flex-col bg-background">
      <SiteNavbar brandOnly />
      <main
        aria-busy="true"
        aria-live="polite"
        className={cn("flex flex-1 flex-col", centered && ["items-center justify-center p-5", AUTH_CENTER])}
      >
        <span className="sr-only">{t("loading")}</span>
        {children}
      </main>
    </div>
  );
}

/** Placeholder for the single centered card of the login, auth-link and invite pages. */
export function AuthCardSkeleton() {
  return (
    <div className="flex w-full max-w-[380px] flex-col gap-3 rounded-xl border border-border bg-card p-6">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-3 w-56 max-w-full" />
      <Skeleton className="h-8 w-full rounded-lg" />
      <Skeleton className="h-8 w-full rounded-lg" />
    </div>
  );
}
