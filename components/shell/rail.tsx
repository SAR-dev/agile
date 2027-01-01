"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const TILE =
  "relative flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-rail-foreground transition-colors hover:bg-card/70 hover:text-foreground md:h-[54px] md:w-16 [&_svg]:size-5";
const TILE_ACTIVE = "bg-card text-primary shadow-sm hover:bg-card hover:text-primary";
const LABEL = "max-w-full truncate px-1 leading-none max-md:sr-only";

/**
 * The rail: one labelled tile per main area, a "More" menu for the rest and the account
 * menu at the foot. 76px wide from 768px; a 52px icon strip on phones.
 */
export function Rail({
  items,
  user,
  signedIn = true,
}: {
  items: RailItem[];
  user?: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  signedIn?: boolean;
}) {
  const t = useTranslations("nav");
  const more = items.filter((item) => item.more);
  const moreActive = more.some((item) => item.active);
  return (
    <nav aria-label={t("areas")} className="flex h-full w-[52px] shrink-0 flex-col items-center bg-rail py-2 md:w-[76px]">
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items
          .filter((item) => !item.more)
          .map((item) => (
            <Link
              key={item.id}
              href={item.href}
              title={item.label}
              aria-current={item.active ? "page" : undefined}
              className={cn(TILE, item.active && TILE_ACTIVE)}
            >
              <NavProgress />
              <item.icon aria-hidden="true" strokeWidth={1.5} />
              <span className={LABEL}>{item.shortLabel ?? item.label}</span>
            </Link>
          ))}
        {more.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={cn(TILE, moreActive && TILE_ACTIVE)}>
                <Ellipsis aria-hidden="true" />
                <span className={LABEL}>{t("more")}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="min-w-48">
              {more.map((item) => (
                <DropdownMenuItem key={item.id} asChild>
                  <Link
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className={cn(item.active && "bg-primary-subtle font-semibold text-primary-strong")}
                  >
                    <item.icon aria-hidden="true" />
                    {item.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {signedIn && user ? <UserMenu user={user} /> : null}
    </nav>
  );
}
