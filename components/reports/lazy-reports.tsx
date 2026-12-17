"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Recharts is ~122KB gz; defer it until a report section mounts (same pattern as board charts). */
const loading = (
  <div className="flex h-[200px] w-full flex-col gap-2" aria-hidden="true">
    <Skeleton className="h-full w-full" />
  </div>
);

export const CycleTimeScatter = dynamic(() => import("./cycle-time-scatter").then((m) => m.CycleTimeScatter), {
  ssr: false,
  loading: () => loading,
});
export const ThroughputChart = dynamic(() => import("./throughput-chart").then((m) => m.ThroughputChart), {
  ssr: false,
  loading: () => loading,
});
export const CreatedResolvedChart = dynamic(() => import("./created-resolved-chart").then((m) => m.CreatedResolvedChart), {
  ssr: false,
  loading: () => loading,
});
export const TimeInStatusChart = dynamic(() => import("./time-in-status-chart").then((m) => m.TimeInStatusChart), {
  ssr: false,
  loading: () => loading,
});
