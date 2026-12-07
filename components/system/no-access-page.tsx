import { House, ShieldX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NoAccessPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  className?: string;
};

/** 403 page for signed-in users without permission. */
function NoAccessPage({
  title = "You don't have access",
  description = "Ask a workspace owner to invite you, or switch to a workspace you belong to.",
  homeHref = "/",
  className,
}: NoAccessPageProps) {
  return (
    <div
      data-slot="no-access-page"
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <ShieldX className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-muted-foreground">403</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Button variant="secondary" asChild>
        <Link href={homeHref}>
          <House className="size-4" aria-hidden="true" />
          Back to workspace
        </Link>
      </Button>
    </div>
  );
}

export { NoAccessPage };
