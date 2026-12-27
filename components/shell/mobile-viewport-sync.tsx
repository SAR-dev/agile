"use client";

import * as React from "react";

/**
 * Keeps the non-sensitive `mobile` cookie in sync with the actual viewport so
 * `proxy.ts` can apply the one central mobile policy during SSR, before any
 * desktop-only page paints.
 */
export function MobileViewportSync() {
  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => {
      const value = query.matches ? "1" : "0";
      const store = (navigator as Navigator & { cookieStore?: { set: (options: Record<string, unknown>) => Promise<void> } }).cookieStore;
      if (store) {
        void store.set({ name: "mobile", value, path: "/", sameSite: "lax", maxAge: 31536000 });
      } else {
        // biome-ignore lint/suspicious/noDocumentCookie: fallback for browsers without the Cookie Store API
        document.cookie = `mobile=${value}; path=/; SameSite=Lax; Max-Age=31536000`;
      }
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return null;
}
