"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { INITIAL_ROWS } from "@/app/showcase/gantt-model";
import { Skeleton } from "@/components/ui/skeleton";

// The roadmap demo pulls in the Gantt timeline; load it as its own chunk and keep it
// client-only, the same way the showcase page loads it.
const GanttShowcase = dynamic(() => import("@/app/showcase/gantt-demos").then((m) => m.GanttShowcase), {
  ssr: false,
  loading: () => <Skeleton className="h-[400px] w-full rounded-lg border border-border" />,
});

/** The showcase roadmap without the confirmation-email task: the landing demo stays a row shorter. */
const LANDING_ROADMAP_ROWS = INITIAL_ROWS.filter((row) => row.key !== "ENG-104");

/** The live roadmap from the showcase, so the Planning section shows the real Gantt beside its sketch. */
export function RoadmapDemo() {
  const t = useTranslations("landing");
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t("plan.roadmapDemo")}</h3>
      <GanttShowcase bare compact weekOnly initialRows={LANDING_ROADMAP_ROWS} />
    </div>
  );
}
