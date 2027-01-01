"use client";

import type * as React from "react";
import { Tooltip } from "@/components/ui/tooltip";

/** A message's avatar; the sender's name shows on hover or keyboard focus. */
export function MessageAvatar({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <Tooltip label={name} side="top">
      <button type="button" aria-label={name} className="flex size-7 shrink-0 cursor-default rounded-full">
        {children}
      </button>
    </Tooltip>
  );
}
