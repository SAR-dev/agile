"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Lazy variants of the recharts-based charts: the ~122 KB gz recharts chunk
 * loads async instead of with the sprint pages' initial JS (the charts sit
 * below the fold and Recharts needs a mounted container anyway).
 */
const loading = () => <Skeleton className="h-[180px] w-full" />;

export const BurndownChart = dynamic(() => import("./burndown-chart").then((m) => m.BurndownChart), {
  ssr: false,
  loading,
});

export const VelocityChart = dynamic(() => import("./velocity-chart").then((m) => m.VelocityChart), {
  ssr: false,
  loading,
});

export const CumulativeFlowChart = dynamic(() => import("./cumulative-flow-chart").then((m) => m.CumulativeFlowChart), {
  ssr: false,
  loading: () => <Skeleton className="h-[200px] w-full" />,
});
