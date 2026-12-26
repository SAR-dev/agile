"use client";

import { SegmentErrorPage } from "@/components/system/segment-error-page";

/** Segment boundary: feedback failures keep the shell and replace only the page. */
export default function FeedbackErrorPage(props: { error: unknown; retry: () => void; reset?: () => void }) {
  return <SegmentErrorPage {...props} homeHref="/feedback" />;
}
