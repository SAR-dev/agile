import type * as React from "react";
import { TableContainer } from "@/components/ui/table-container";
import { cn } from "@/lib/utils";

/** Dense table: 32px rows, 11px uppercase-ish header, hairline row separators. */
function Table({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<"table"> & {
  /** Extra classes for the scroll wrapper. Give it a `max-h-*` plus `overflow-y-auto` to keep a `TableHeader sticky` in view. */
  containerClassName?: string;
}) {
  return (
    <TableContainer className={containerClassName}>
      <table data-slot="table" className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />
    </TableContainer>
  );
}

/** `sticky` pins the header row inside the scroll wrapper (see `Table`'s `containerClassName`). */
function TableHeader({ className, sticky, ...props }: React.ComponentProps<"thead"> & { sticky?: boolean }) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "[&_tr]:border-b [&_tr]:border-border",
        sticky && "[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-card [&_th]:shadow-[inset_0_-1px_0_var(--color-border)]",
        className,
      )}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "h-8 border-b border-border/70 transition-colors hover:bg-accent/60 data-[state=selected]:bg-primary-subtle",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-8 px-2 text-left align-middle text-[11px] font-semibold tracking-wide whitespace-nowrap text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return <td data-slot="table-cell" className={cn("px-2 align-middle whitespace-nowrap", className)} {...props} />;
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow };
