import { MeetingFormSkeleton } from "@/components/meetings/meeting-form-skeleton";

/** Fallback while the form page streams in; the shell is already on screen from the layout. */
export default function MeetingFormLoading() {
  return <MeetingFormSkeleton />;
}
