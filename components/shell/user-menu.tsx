"use client";

import { BookOpen, Check, LogOut, MessageSquarePlus, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { myWorkspacesAction } from "@/app/actions/project-nav";
import { UserAvatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import { postJson } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/** Trigger layout for each place the menu sits: the rail, the admin sidebar, or the phone menu panel. */
const TRIGGER = {
  rail: "size-9 justify-center rounded-full hover:bg-card/70",
  sidebar: "h-[30px] w-full gap-2 rounded-md px-2.5 hover:bg-accent side-narrow:size-8 side-narrow:justify-center side-narrow:px-0",
  panel: "h-10 w-full gap-3 rounded-md px-2.5 hover:bg-accent",
};
const NAME = { rail: "sr-only", sidebar: "side-narrow:sr-only", panel: "" };
const AVATAR = { rail: "", sidebar: "md:size-5 md:text-[9px]", panel: "md:size-5 md:text-[9px]" };

/**
 * Top-bar account menu (section 8): the avatar opens Profile, Account settings,
 * Feedback and Log out. Replaces the text sign-out button and the rail's avatar.
 */
export function UserMenu({
  user,
  variant = "rail",
  tooltip = false,
  collapsed = false,
}: {
  tooltip?: boolean;
  user: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  variant?: keyof typeof TRIGGER;
  /** Icon-only when the rail is collapsed. */
  collapsed?: boolean;
}) {
  const router = useRouter();
  const { ws } = useParams<{ ws?: string }>() ?? {};
  const t = useTranslations("auth");
  const nav = useTranslations("nav");
  const common = useTranslations("common");
  const [pending, setPending] = React.useState(false);
  const [workspaces, setWorkspaces] = React.useState<Awaited<ReturnType<typeof myWorkspacesAction>>>();
  const [loadingWorkspaces, setLoadingWorkspaces] = React.useState(false);

  // Loaded on open so renamed and newly joined workspaces are always current.
  const loadWorkspaces = (open: boolean) => {
    if (!open) return;
    setLoadingWorkspaces(true);
    void myWorkspacesAction()
      .then((result) => {
        if (result.ok) setWorkspaces(result);
      })
      .catch(() => undefined)
      .finally(() => setLoadingWorkspaces(false));
  };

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
    <DropdownMenu onOpenChange={loadWorkspaces}>
      <Tooltip label={user.name} side="right" enabled={tooltip}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={nav("accountNamed", { name: user.name })}
            aria-haspopup="menu"
            className={cn(
              "flex shrink-0 items-center rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
              variant === "rail"
                ? collapsed
                  ? TRIGGER.rail
                  : "h-[30px] w-full gap-2 rounded-md px-2.5 hover:bg-accent"
                : TRIGGER[variant],
            )}
          >
            <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className={cn("size-[26px]", AVATAR[variant])} />
            <span className={cn("min-w-0 truncate text-sm", variant === "rail" ? (collapsed ? "sr-only" : "") : NAME[variant])}>
              {user.name}
            </span>
          </button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="start" side={variant === "panel" ? "top" : "right"} className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5 normal-case">
          <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
          {user.email ? <span className="truncate text-xs font-normal text-muted-foreground lowercase">{user.email}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{nav("yourWorkspaces")}</DropdownMenuLabel>
        {workspaces?.ok
          ? workspaces.data.map((workspace) => (
              <DropdownMenuItem key={workspace.id} asChild>
                <Link href={`/w/${workspace.slug}`} aria-current={workspace.slug === ws ? "true" : undefined}>
                  <WorkspaceIcon
                    workspaceId={workspace.id}
                    initials={workspace.name.slice(0, 2).toUpperCase()}
                    iconKey={workspace.iconKey}
                    className="size-5 text-[9px]"
                  />
                  <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                  {workspace.slug === ws ? <Check aria-hidden="true" className="size-4" /> : null}
                </Link>
              </DropdownMenuItem>
            ))
          : null}
        {loadingWorkspaces && !workspaces?.ok ? <DropdownMenuItem disabled>{common("loading")}</DropdownMenuItem> : null}
        <DropdownMenuItem asChild>
          <Link href="/w">{nav("allWorkspaces")}</Link>
        </DropdownMenuItem>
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
        <DropdownMenuItem asChild>
          <Link href="/docs">
            <BookOpen aria-hidden="true" className="size-4" />
            {nav("documentation")}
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
