"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Below-the-fold marketing graphics (motion + previews), loaded lazily so
 * the landing page's first paint does not pay for animation code that
 * only plays on scroll. Same exports as ./feature-graphics + ./previews.
 */
const loading = () => <Skeleton className="h-48 w-full rounded-lg border border-border" />;

export const TriageGraphic = dynamic(() => import("./feature-graphics").then((m) => m.TriageGraphic), { ssr: false, loading });
