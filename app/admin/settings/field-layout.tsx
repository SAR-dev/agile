import type * as React from "react";

/** A titled block of related settings: title on the left from `lg`, fields on the right. */
export function FieldGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 border-t border-border p-0 pt-4">
      <legend className="sr-only">{title}</legend>
      <div className="grid gap-3 lg:grid-cols-[160px_minmax(0,1fr)]">
        <p aria-hidden="true" className="text-sm font-semibold">
          {title}
        </p>
        <div className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
      </div>
    </fieldset>
  );
}

export function FieldHint({ id, children }: { id: string; children?: React.ReactNode }) {
  return children ? (
    <p id={id} className="text-xs text-muted-foreground">
      {children}
    </p>
  ) : null;
}
