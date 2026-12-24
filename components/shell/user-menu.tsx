"use client";

import { LogOut, MessageSquarePlus, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { postJson } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/** Trigger layout for each place the menu sits: the rail, the admin sidebar, or the phone menu panel. */
const TRIGGER = {
  rail: "size-[34px] justify-center md:h-[30px] md:w-full md:justify-start md:gap-2 md:rounded-md md:px-2.5 md:hover:bg-accent hover:bg-card/70",
  sidebar: "h-[30px] w-full gap-2 rounded-md px-2.5 hover:bg-accent max-xl:size-8 max-xl:justify-center max-xl:px-0",
  panel: "h-10 w-full gap-3 rounded-md px-2.5 hover:bg-accent",
};
const NAME = { rail: "hidden md:block", sidebar: "max-xl:sr-only", panel: "" };

/**
 * Top-bar account menu (section 8): the avatar opens Profile, Account settings,
 * Feedback and Log out. Replaces the text sign-out button and the rail's avatar.
 */
export function UserMenu({
  user,
  variant = "rail",
}: {
  user: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  variant?: keyof typeof TRIGGER;
}) {
  const router = useRouter();
  const { ws } = useParams<{ ws?: string }>() ?? {};
  const t = useTranslations("auth");
  const nav = useTranslations("nav");
  const [pending, setPending] = React.useState(false);

  const signOut = async () => {
    if (pending) return;
    setPending(true);
    const result = await postJson("/api/auth/logout", {});
    if (!result.ok) {
      setPending(false);
      toast.error(result.error.message);
      return;
    }
    router.push("/login");
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={nav("accountNamed", { name: user.name })}
          aria-haspopup="menu"
          className={cn(
            "flex shrink-0 items-center rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
            TRIGGER[variant],
          )}
        >
          <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-[26px] md:size-5 md:text-[9px]" />
          <span className={cn("min-w-0 truncate text-sm", NAME[variant])}>{user.name}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={variant === "panel" ? "top" : "right"} className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5 normal-case">
          <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
          {user.email ? <span className="truncate text-xs font-normal text-muted-foreground lowercase">{user.email}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ws ? (
          <DropdownMenuItem asChild>
            <Link href={`/w/${ws}/people/${user.id}`}>
              <User aria-hidden="true" className="size-4" />
              {nav("viewProfile")}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/account/profile">
            <User aria-hidden="true" className="size-4" />
            {nav("profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/security">
            <ShieldCheck aria-hidden="true" className="size-4" />
            {t("accountSettings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/feedback">
            <MessageSquarePlus aria-hidden="true" className="size-4" />
            {nav("feedback")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={pending} onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" className="size-4" />
          {t("logOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
