"use client";

import { Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type HeadingAnchorProps = {
  id: string;
  level?: 1 | 2 | 3 | 4;
  children: React.ReactNode;
  onCopy?: (href: string) => void;
  className?: string;
};

const LEVEL_CLASS: Record<NonNullable<HeadingAnchorProps["level"]>, string> = {
  1: "text-2xl font-semibold",
  2: "text-xl font-semibold",
  3: "text-lg font-semibold",
  4: "text-base font-semibold",
};

/** Heading with a hover/focus copy-link anchor (Wave 0). The button is the keyboard path. */
function HeadingAnchor({ id, level = 2, children, onCopy, className }: HeadingAnchorProps) {
  const t = useTranslations("wave0.headingAnchor");
  const tc = useTranslations("common");
  const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4";

  const copy = async () => {
    const href = `#${id}`;
    onCopy?.(href);
    try {
      await navigator.clipboard.writeText(`${window.location.pathname}${href}`);
    } catch {
      toast.error(tc("copyFailed"));
    }
  };

  return (
    <Tag id={id} data-slot="heading-anchor" className={cn("group flex scroll-mt-20 items-center gap-1.5", LEVEL_CLASS[level], className)}>
      <span className="min-w-0">{children}</span>
      <button
        type="button"
        aria-label={t("copyLink")}
        onClick={() => void copy()}
        className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity outline-none group-hover:opacity-100 [@media(hover:none)]:opacity-100 focus-visible:opacity-100 hover:bg-accent"
      >
        <Link2 className="size-4" aria-hidden="true" />
      </button>
    </Tag>
  );
}

export type { HeadingAnchorProps };
export { HeadingAnchor };
