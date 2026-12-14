"use client";

import Image from "next/image";
import { createContext, type ReactNode, useContext } from "react";

const LogoContext = createContext("/logo.svg");

/** Carries the runtime logo URL to client and server-rendered brand blocks alike. */
export function BrandingProvider({ logoUrl, children }: { logoUrl: string; children: ReactNode }) {
  return <LogoContext.Provider value={logoUrl}>{children}</LogoContext.Provider>;
}

/** The decorative logo mark; pair it with the app name. */
export function BrandLogo({ size = 24, priority = false }: { size?: 16 | 24; priority?: boolean }) {
  const logoUrl = useContext(LogoContext);
  return (
    <Image
      src={logoUrl}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      // Operator files are served as they are: no optimizer allowlist to configure.
      unoptimized
      priority={priority}
      className={size === 16 ? "size-4 object-contain" : "size-6 object-contain"}
    />
  );
}
