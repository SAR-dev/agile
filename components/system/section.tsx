import * as React from "react";
import { cn } from "@/lib/utils";

type SectionProps = {
  /** Explicit section id; when set, the heading gets `id="<id>-title"` and the section references it. */
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  titleClassName?: string;
  /** Showcase sections are discovered by `data-showcase-section` for the demo nav. */
  showcase?: boolean;
  /** Short label for the showcase side nav, when the full heading is too long for the 200px sidebar. */
  navLabel?: string;
};

/**
 * One titled block used across showcase, project settings and docs pages:
 * heading (+ optional description), then content. Visual variants are
 * passed in via className/titleClassName by the caller.
 */
function Section({ id, title, description, children, className, titleClassName, showcase, navLabel }: SectionProps) {
  const autoId = React.useId();
  const sectionId = id ?? autoId;
  const titleId = id ? `${id}-title` : undefined;
  return (
    <section
      id={sectionId}
      {...(showcase ? { "data-showcase-section": true } : {})}
      {...(navLabel ? { "data-showcase-nav": navLabel } : {})}
      {...(titleId ? { "aria-labelledby": titleId } : {})}
      className={cn("flex min-w-0 flex-col", className)}
    >
      {description ? (
        <div>
          <h2 id={titleId} className={titleClassName}>
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      ) : (
        <h2 id={titleId} className={titleClassName}>
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export { Section };
