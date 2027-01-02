"use client";

import { type LucideIcon, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type MenuAction = {
  label: string;
  icon: LucideIcon;
  onSelect?: () => void;
  href?: string;
  disabled?: boolean;
  destructive?: boolean;
  /** Opens an inline editor: focus must stay there instead of returning to the ⋯ button. */
  opensEditor?: boolean;
};

export type MenuGroup = { label?: string; items: (MenuAction | false | null | undefined)[] };

/** The ⋯ menu of the meeting page: labelled groups with separators; renders nothing when no action applies. */
export function RowActionsMenu({ label, groups, disabled }: { label: string; groups: MenuGroup[]; disabled?: boolean }) {
  const keepFocus = React.useRef(false);
  const visible = groups
    .map((group) => ({ label: group.label, items: group.items.filter((item): item is MenuAction => Boolean(item)) }))
    .filter((group) => group.items.length > 0);
  if (visible.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} disabled={disabled}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (keepFocus.current) event.preventDefault();
          keepFocus.current = false;
        }}
      >
        {visible.map((group, index) => (
          <React.Fragment key={group.label ?? index}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuGroup>
              {group.label ? <DropdownMenuLabel>{group.label}</DropdownMenuLabel> : null}
              {group.items.map(({ label: text, icon: Icon, href, onSelect, disabled: off, destructive, opensEditor }) => {
                const body = (
                  <>
                    <Icon className="size-4" aria-hidden="true" /> {text}
                  </>
                );
                return (
                  <DropdownMenuItem
                    key={text}
                    asChild={Boolean(href)}
                    disabled={off}
                    variant={destructive ? "destructive" : "default"}
                    onSelect={() => {
                      keepFocus.current = Boolean(opensEditor);
                      onSelect?.();
                    }}
                  >
                    {href ? <Link href={href}>{body}</Link> : body}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
