"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** Wraps a name or avatar in a link to that person's profile; outside a workspace it renders as is. */
export function PersonLink({ id, children, className }: { id?: string; children: React.ReactNode; className?: string }) {
  const params = useParams<{ ws?: string }>();
  if (!id || !params?.ws) return children;
  return (
    <Link
      onClick={(event) => event.stopPropagation()}
      href={`/w/${params.ws}/people/${id}`}
      className={cn("rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring/40", className)}
    >
      {children}
    </Link>
  );
}
