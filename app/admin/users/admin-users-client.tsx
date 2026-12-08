"use client";

import { KeyRound, LogOut, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminResetTotpAction, adminRevokeSessionsAction, adminSetUserActiveAction } from "@/app/actions/admin";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAdminAction } from "../use-admin-action";

type Row = {
  id: string;
  name: string;
  email: string;
  systemRole: "user" | "admin";
  deactivated: boolean;
  totpEnabled: boolean;
  workspaces: number;
};

type Confirm = { kind: "sessions" | "totp"; user: Row } | null;

export function AdminUsersClient({ users, query, currentUserId }: { users: Row[]; query: string; currentUserId: string }) {
  const router = useRouter();
  const [search, setSearch] = useState(query);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const { run, pending } = useAdminAction();

  function submitSearch(value: string) {
    router.push(value.trim() ? `/admin/users?q=${encodeURIComponent(value.trim())}` : "/admin/users");
  }

  function runConfirmed() {
    if (!confirm) return;
    const { kind, user } = confirm;
    if (kind === "sessions")
      run(
        () => adminRevokeSessionsAction({ userId: user.id }),
        `Signed ${user.name} out everywhere`,
        () => setConfirm(null),
      );
    else
      run(
        () => adminResetTotpAction({ userId: user.id }),
        `Two-factor reset for ${user.name}`,
        () => setConfirm(null),
      );
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch(search);
        }}
      >
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or email"
          aria-label="Search users"
          className="max-w-sm"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {query ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSearch("");
              submitSearch("");
            }}
          >
            Clear
          </Button>
        ) : null}
      </form>

      {users.length === 0 ? (
        <EmptyState
          title={query ? `No accounts match “${query}”.` : "No accounts yet. Users are created when they accept an invite."}
          action={
            query ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  submitSearch("");
                }}
              >
                Clear search
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-3">User</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="max-md:hidden">Two-factor</TableHead>
                <TableHead className="text-right max-md:hidden">Workspaces</TableHead>
                <TableHead className="pr-3 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                return (
                  <TableRow key={user.id} data-user-email={user.email} className="h-12">
                    <TableCell className="max-w-0 min-w-44 pl-3">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar id={user.id} name={user.name} className="size-7 shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {user.name}
                            {isSelf ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {user.deactivated ? <Lozenge tone="danger">Deactivated</Lozenge> : <Lozenge tone="done">Active</Lozenge>}
                        {user.systemRole === "admin" ? <Lozenge>System admin</Lozenge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-md:hidden">{user.totpEnabled ? "On" : "Off"}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums max-md:hidden">{user.workspaces}</TableCell>
                    <TableCell className="pr-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={pending || (isSelf && !user.deactivated)}
                          title={isSelf && !user.deactivated ? "You can't deactivate your own account" : undefined}
                          onClick={() =>
                            run(
                              () => adminSetUserActiveAction({ userId: user.id, active: user.deactivated }),
                              user.deactivated ? `${user.name} reactivated` : `${user.name} deactivated and signed out`,
                            )
                          }
                        >
                          {user.deactivated ? "Reactivate" : "Deactivate"}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${user.name}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setConfirm({ kind: "sessions", user })}>
                              <LogOut aria-hidden="true" />
                              Revoke sessions
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setConfirm({ kind: "totp", user })} disabled={!user.totpEnabled}>
                              <KeyRound aria-hidden="true" />
                              Reset 2FA
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "totp" ? `Reset two-factor for ${confirm.user.name}?` : `Revoke all sessions for ${confirm?.user.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "totp"
                ? "Their authenticator and recovery codes are removed. They can set up two-factor again from their account security page."
                : "They are signed out on every device and must sign in again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                runConfirmed();
              }}
            >
              {confirm?.kind === "totp" ? "Reset 2FA" : "Revoke sessions"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
