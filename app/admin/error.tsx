"use client";

import { SegmentErrorPage } from "@/components/system/segment-error-page";

/** Segment boundary: admin failures keep the shell and replace only the page. */
export default function AdminErrorPage(props: { error: unknown; retry: () => void; reset?: () => void }) {
  return <SegmentErrorPage {...props} homeHref="/admin" />;
}
