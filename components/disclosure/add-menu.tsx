"use client";

import { type LucideIcon, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type AddMenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  /** Items the person cannot add (no permission, already at a limit) are left out, not greyed. */
  hidden?: boolean;
};

type AddMenuProps = {
  items: AddMenuItem[];
  /** Replaces the default "Add" caption. */
  label?: string;
  className?: string;
};

/** The page's one `Add` dropdown. It renders nothing when there is nothing to add. */
function AddMenu({ items, label, className }: AddMenuProps) {
  const t = useTranslations("disclosure");
  const available = items.filter((item) => !item.hidden);
  if (available.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" data-slot="add-menu-trigger" className={className ?? "pointer-coarse:h-11"}>
          <Plus className="size-4" aria-hidden="true" /> {label ?? t("add")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {available.map((item) => {
          const Icon = item.icon;
          return (
            <DropdownMenuItem key={item.id} onSelect={item.onSelect} className="pointer-coarse:min-h-11">
              {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden="true" /> : null}
              {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type { AddMenuItem, AddMenuProps };
export { AddMenu };
