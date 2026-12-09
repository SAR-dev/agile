"use client";

import * as React from "react";

/**
 * Registers /sw.js so the app is installable and shows an offline page. Production only:
 * a worker in `next dev` fights HMR and hides stale-asset bugs. Registration failure is
 * non-fatal and silent; the app works the same without the worker.
 */
export function ServiceWorkerRegister() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
