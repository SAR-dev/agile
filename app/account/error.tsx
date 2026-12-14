"use client";

import { SegmentErrorPage } from "@/components/system/segment-error-page";

/** Segment boundary: account failures keep the shell and replace only the page. */
export default function AccountErrorPage(props: { error: unknown; retry: () => void; reset?: () => void }) {
  return <SegmentErrorPage {...props} homeHref="/account/profile" />;
}
