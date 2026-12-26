import { SiteHeader } from "@/components/marketing/site-header";
import { Skeleton } from "@/components/ui/skeleton";

/** Docs loading fallback: keeps the public header on screen while Markdown streams. */
export default function DocsLoading() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-[900px] flex-col gap-4 px-5 py-12">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/6" />
      </main>
    </div>
  );
}
