"use client";

import * as React from "react";
import { MyDayNoticeDialog } from "./my-day-notice-dialog";
import { registerNoticeHost } from "./notice-request";

/** Shows the first-use notice when a menu action needs it, then lets the action continue. */
export function MyDayNoticeHost() {
  const [pending, setPending] = React.useState<((confirmed: boolean) => void) | null>(null);

  React.useEffect(() => registerNoticeHost(() => new Promise<boolean>((resolve) => setPending(() => resolve))), []);

  const answer = (confirmed: boolean) => {
    pending?.(confirmed);
    setPending(null);
  };

  return <MyDayNoticeDialog open={pending !== null} onConfirmed={() => answer(true)} onCancel={() => answer(false)} />;
}
