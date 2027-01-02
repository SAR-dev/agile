"use client";

import { SegmentErrorPage } from "@/components/system/segment-error-page";

/** Segment boundary for wiki pages: rail, sidebar and topbar stay mounted. */
export default function WikiErrorPage(props: { error: unknown; retry: () => void; reset?: () => void }) {
  return <SegmentErrorPage {...props} homeHref="/w" />;
}
