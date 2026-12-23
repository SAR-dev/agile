"use client";

import { BadgePlus, KeyRound, LogOut, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { adminResetTotpAction, adminRevokeSessionsAction, adminSetUserActiveAction, adminSetUserTitleAction } from "@/app/actions/admin";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAdminAction } from "../use-admin-action";

type Row = {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  avatarUrl?: string | null;
  systemRole: "user" | "admin";
  deactivated: boolean;
  totpEnabled: boolean;
  workspaces: number;
};

type Confirm = { kind: "sessions" | "totp" | "deactivate"; user: Row } | null;

export function AdminUsersClient({ users, query, currentUserId }: { users: Row[]; query: string; currentUserId: string }) {
  const router = useRouter();
  const t = useTranslations("admin");
  const nav = useTranslations("nav");
  const [search, setSearch] = useState(query);
  const [confirm, setConfirm] = useState<Confirm>(null);
  // The title dialog works on one person at a time; an empty value clears it.
  const [titleUser, setTitleUser] = useState<Row | null>(null);
  const [titleValue, setTitleValue] = useState("");
  const { run, pending } = useAdminAction();

  function openTitle(user: Row) {
    setTitleUser(user);
    setTitleValue(user.jobTitle ?? "");
  }

  function saveTitle() {
    if (!titleUser) return;
    const user = titleUser;
    const title = titleValue.trim() || null;
    void run(
      () => adminSetUserTitleAction({ userId: user.id, title }),
      title ? t("titleSetFor", { name: user.name, title }) : t("titleClearedFor", { name: user.name }),
      () => setTitleUser(null),
    );
  }

  function submitSearch(value: string) {
    router.push(value.trim() ? `/admin/users?q=${encodeURIComponent(value.trim())}` : "/admin/users");
  }

  function runConfirmed() {
    if (!confirm) return;
    const { kind, user } = confirm;
    if (kind === "sessions")
      run(
        () => adminRevokeSessionsAction({ userId: user.id }),
        t("signedOutEverywhere", { name: user.name }),
        () => setConfirm(null),
      );
    else if (kind === "deactivate")
      run(
        () => adminSetUserActiveAction({ userId: user.id, active: false }),
        t("deactivatedAndSignedOut", { name: user.name }),
        () => setConfirm(null),
      );
    else
      run(
        () => adminResetTotpAction({ userId: user.id }),
        t("twoFactorResetFor", { name: user.name }),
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
          placeholder={t("searchNameOrEmail")}
          aria-label={t("searchUsers")}
          className="max-w-sm"
        />
        <Button type="submit" variant="secondary">
          {t("search")}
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
            {t("clear")}
          </Button>
        ) : null}
      </form>

      {users.length === 0 ? (
        <EmptyState
          title={query ? t("noAccountsMatch", { query }) : t("noAccounts")}
          action={
            query ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  submitSearch("");
                }}
              >
                {t("clearSearch")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-3">{t("user")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead className="max-md:hidden">{t("twoFactor")}</TableHead>
                <TableHead className="text-right max-md:hidden">{nav("workspaces")}</TableHead>
                <TableHead className="pr-3 text-right">
                  <span className="sr-only">{t("actions")}</span>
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
                        <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-7 shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {user.name}
                            {isSelf ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{t("you")}</span> : null}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                          {user.jobTitle ? <p className="truncate text-xs text-muted-foreground">{user.jobTitle}</p> : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {user.deactivated ? (
                          <Lozenge tone="danger">{t("deactivated")}</Lozenge>
                        ) : (
                          <Lozenge tone="done">{t("activeUser")}</Lozenge>
                        )}
                        {user.systemRole === "admin" ? <Lozenge>{nav("systemAdmin")}</Lozenge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-md:hidden">{user.totpEnabled ? t("on") : t("off")}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums max-md:hidden">{user.workspaces}</TableCell>
                    <TableCell className="pr-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={pending || (isSelf && !user.deactivated)}
                          title={isSelf && !user.deactivated ? t("cannotDeactivateSelf") : undefined}
                          onClick={() =>
                            user.deactivated
                              ? run(
                                  () => adminSetUserActiveAction({ userId: user.id, active: true }),
                                  t("reactivated", { name: user.name }),
                                )
                              : setConfirm({ kind: "deactivate", user })
                          }
                        >
                          {user.deactivated ? t("reactivateUser") : t("deactivateUser")}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon-sm" variant="ghost" aria-label={t("moreActionsFor", { name: user.name })}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setConfirm({ kind: "sessions", user })}>
                              <LogOut aria-hidden="true" />
                              {t("revokeSessions")}
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setConfirm({ kind: "totp", user })} disabled={!user.totpEnabled}>
                              <KeyRound aria-hidden="true" />
                              {t("reset2fa")}
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => openTitle(user)}>
                              <BadgePlus aria-hidden="true" />
                              {t("setTitle")}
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

      <Dialog open={titleUser !== null} onOpenChange={(open) => !open && !pending && setTitleUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("titleDialog.title", { name: titleUser?.name ?? "" })}</DialogTitle>
            <DialogDescription>{t("titleDialog.description")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveTitle();
            }}
            className="flex flex-col gap-3"
          >
            <div className="grid gap-1.5">
              <Label htmlFor="admin-user-title">{t("titleDialog.label")}</Label>
              <Input
                id="admin-user-title"
                value={titleValue}
                onChange={(event) => setTitleValue(event.target.value)}
                maxLength={80}
                placeholder={t("titleDialog.placeholder")}
                disabled={pending}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="secondary" disabled={pending} onClick={() => setTitleUser(null)}>
                {t("titleDialog.cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {t("titleDialog.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && pending) return;
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "totp"
                ? t("resetTwoFactorTitle", { name: confirm.user.name })
                : confirm?.kind === "deactivate"
                  ? t("deactivateUserTitle", { name: confirm.user.name })
                  : t("revokeSessionsTitle", { name: confirm?.user.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "totp"
                ? t("resetTwoFactorDescription")
                : confirm?.kind === "deactivate"
                  ? t("deactivateUserBody")
                  : t("revokeSessionsDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={(event) => {
                event.preventDefault();
                runConfirmed();
              }}
            >
              {confirm?.kind === "totp" ? t("reset2fa") : confirm?.kind === "deactivate" ? t("deactivateUser") : t("revokeSessions")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
