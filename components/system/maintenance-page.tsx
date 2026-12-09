import { Construction } from "lucide-react";
import { cn } from "@/lib/utils";

type MaintenancePageProps = {
  title?: string;
  description?: string;
  window?: string;
  className?: string;
};

/** Static-style 503 page intended to be served directly by Caddy during maintenance. No client JS. */
function MaintenancePage({
  title = "We'll be back soon",
  description = "The workspace is down for scheduled maintenance. Your issues and pages are safe.",
  window = "Today, 02:00–04:00 UTC",
  className,
}: MaintenancePageProps) {
  return (
    <div
      data-slot="maintenance-page"
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Construction className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <span className="mx-auto rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          Maintenance in progress
        </span>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        <p className="text-xs text-muted-foreground">
          Window: <span className="font-mono text-foreground">{window}</span>
        </p>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        503 · Please check back shortly.
      </p>
      {/* Plain link, no client JS: this page may be served while the app is down. */}
      <a href="/" className="text-xs text-primary underline-offset-4 hover:underline">
        Try the app again
      </a>
    </div>
  );
}

export { MaintenancePage };
