import Link from "next/link";
import * as React from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export type PageCrumb = { label: string; href?: string };

/** Space and ancestor trail above a page title; the same row in the view and the editor, so the title does not move. */
export function PageBreadcrumb({ items }: { items: PageCrumb[] }) {
  // Without ancestors the trail only repeats the top bar.
  if (items.length <= 2) return null;
  return (
    <Breadcrumb className="mb-3">
      <BreadcrumbList>
        {items.map((crumb, index) => (
          <React.Fragment key={`${crumb.href ?? "page"}-${crumb.label}`}>
            <BreadcrumbItem>
              {crumb.href ? (
                <BreadcrumbLink asChild>
                  <Link href={crumb.href}>{crumb.label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
            {index < items.length - 1 ? <BreadcrumbSeparator /> : null}
          </React.Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
