"use client";

import { LogOut, ShieldCheck, User } from "lucide-react";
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

/**
 * Top-bar account menu (section 8): the avatar opens Profile, Account settings and
 * Log out. Replaces the text sign-out button and the rail's avatar.
 */
export function UserMenu({ user }: { user: { id: string; name: string; email?: string | null; avatarUrl?: string | null } }) {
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
          className="flex size-[34px] shrink-0 items-center justify-center rounded-lg md:h-[30px] md:w-full md:justify-start md:gap-2 md:rounded-md md:px-2.5 md:hover:bg-accent transition-colors hover:bg-card/70 focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
        >
          <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-[26px] md:size-5 md:text-[9px]" />
          <span className="hidden min-w-0 truncate text-sm md:block">{user.name}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" className="w-56">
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
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={pending} onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" className="size-4" />
          {t("logOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
