import { FileQuestion, House } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NotFoundPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  className?: string;
};

/** 404 page. Static markup so it can be rendered from not-found.tsx. */
function NotFoundPage({
  title = "Page not found",
  description = "The page you were looking for doesn't exist or has been moved.",
  homeHref = "/",
  className,
}: NotFoundPageProps) {
  return (
    <div
      data-slot="not-found-page"
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <FileQuestion className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-muted-foreground">404</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Button asChild>
        <Link href={homeHref}>
          <House className="size-4" aria-hidden="true" />
          Home
        </Link>
      </Button>
    </div>
  );
}

export { NotFoundPage };
