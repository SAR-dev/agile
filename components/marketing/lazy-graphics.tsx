"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Below-the-fold marketing graphics (motion + previews), loaded lazily so
 * the landing page's first paint does not pay for animation code that
 * only plays on scroll. Same exports as ./feature-graphics + ./previews.
 */
const loading = () => <Skeleton className="h-48 w-full rounded-lg border border-border" />;

export const BaselinesChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.BaselinesChipGraphic), {
  ssr: false,
  loading,
});
export const CalendarChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.CalendarChipGraphic), {
  ssr: false,
  loading,
});
export const FieldsChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.FieldsChipGraphic), {
  ssr: false,
  loading,
});
export const WorklogsChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.WorklogsChipGraphic), {
  ssr: false,
  loading,
});
export const BoardGraphic = dynamic(() => import("./feature-graphics").then((m) => m.BoardGraphic), { ssr: false, loading });
export const BurndownGraphic = dynamic(() => import("./feature-graphics").then((m) => m.BurndownGraphic), {
  ssr: false,
  loading,
});
export const ConfigureChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.ConfigureChipGraphic), {
  ssr: false,
  loading,
});
export const FiltersChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.FiltersChipGraphic), {
  ssr: false,
  loading,
});
export const TicketsChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.TicketsChipGraphic), {
  ssr: false,
  loading,
});
export const NotificationsChipGraphic = dynamic(() => import("./feature-graphics").then((m) => m.NotificationsChipGraphic), {
  ssr: false,
  loading,
});
export const SearchGraphic = dynamic(() => import("./feature-graphics").then((m) => m.SearchGraphic), { ssr: false, loading });
export const SprintGraphic = dynamic(() => import("./feature-graphics").then((m) => m.SprintGraphic), { ssr: false, loading });
export const TriageGraphic = dynamic(() => import("./feature-graphics").then((m) => m.TriageGraphic), { ssr: false, loading });
export const DayPlanGraphic = dynamic(() => import("./day-plan-graphic").then((m) => m.DayPlanGraphic), { ssr: false, loading });
export const PlanPreview = dynamic(() => import("./previews").then((m) => m.PlanPreview), { ssr: false, loading });
export const PlatformPreview = dynamic(() => import("./previews").then((m) => m.PlatformPreview), { ssr: false, loading });
export const StackPreview = dynamic(() => import("./previews").then((m) => m.StackPreview), { ssr: false, loading });
