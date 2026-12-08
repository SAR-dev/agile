"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { adminResetTotpAction, adminRevokeSessionsAction, adminSetUserActiveAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";

type Row = {
  id: string;
  name: string;
  email: string;
  systemRole: "user" | "admin";
  deactivated: boolean;
  totpEnabled: boolean;
  workspaces: number;
};

export function AdminUsersClient({ users }: { users: Row[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, message: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error?.message ?? "Action failed");
      else {
        toast.success(message);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          router.push(`/admin/users?q=${encodeURIComponent(query)}`);
        }}
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name or email"
          aria-label="Search users"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {users.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No users found.</p> : null}
        {users.map((user) => (
          <div key={user.id} data-user-email={user.email} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {user.email} · {user.workspaces} workspace{user.workspaces === 1 ? "" : "s"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {user.systemRole === "admin" ? <Lozenge>System admin</Lozenge> : null}
              {user.deactivated ? <Lozenge tone="danger">Deactivated</Lozenge> : null}
              {user.totpEnabled ? <Lozenge tone="done">2FA</Lozenge> : null}
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => run(() => adminSetUserActiveAction({ userId: user.id, active: user.deactivated }), "User updated")}
              >
                {user.deactivated ? "Reactivate" : "Deactivate"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => run(() => adminRevokeSessionsAction({ userId: user.id }), "Sessions revoked")}
              >
                Revoke sessions
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => run(() => adminResetTotpAction({ userId: user.id }), "2FA reset")}
              >
                Reset 2FA
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
