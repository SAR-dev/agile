"use client";

import { SegmentErrorPage } from "@/components/system/segment-error-page";

/** Segment boundary: workspace failures keep the shell and replace only the page. */
export default function WorkspaceErrorPage(props: { error: unknown; retry: () => void; reset?: () => void }) {
  return <SegmentErrorPage {...props} homeHref="/w" />;
}
