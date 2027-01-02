import { PageSkeleton } from "@/components/system/page-skeleton";

/** Shell page fallback: the shared `PageSkeleton` geometry, nothing else. */
export default function MeetingPlacesLoading() {
  return <PageSkeleton />;
}
