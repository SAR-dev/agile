"use client";

import * as React from "react";
import { toast } from "sonner";
import { updateProfileAction } from "@/app/actions/preferences";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** The account screen only needs these three fields; no mock types here. */
type ProfileUser = { id: string; name: string; email: string };
type ProfileWorkspace = { id: string; name: string; initials: string; role: "owner" | "member" };

const TIMEZONES = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "Asia/Tokyo"] as const;

function ProfileForm({
  user,
  workspaces,
  ownerCounts,
  initialTimezone,
}: {
  user: ProfileUser;
  workspaces: ProfileWorkspace[];
  ownerCounts: Record<string, number>;
  initialTimezone: string;
}) {
  const [name, setName] = React.useState(user.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [timezone, setTimezone] = React.useState<string>(initialTimezone);
  const [src, setSrc] = React.useState<string | null>(null);
  const [joined, setJoined] = React.useState<ProfileWorkspace[]>(workspaces);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setNameError("Enter your name (1–80 characters).");
      return;
    }
    const result = await updateProfileAction({ name: trimmed, timezone });
    if (!result.ok) {
      setNameError(result.error.fields?.name ?? result.error.message);
      return;
    }
    setNameError(null);
    setName(result.data.name);
    toast.success("Profile saved");
  };

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <form className="flex flex-col gap-5" onSubmit={save}>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Photo</h2>
          <AvatarUploader
            user={{ id: user.id, name }}
            src={src}
            onUpload={(file) => {
              const next = URL.createObjectURL(file);
              setSrc((old) => {
                if (old) URL.revokeObjectURL(old);
                return next;
              });
              toast.success("Photo updated in this prototype");
              return { ok: true };
            }}
            onRemove={() => {
              setSrc(null);
              toast.success("Photo removed in this prototype");
              return { ok: true };
            }}
          />
        </section>

        <Separator />

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Details</h2>
          <div className="grid gap-1.5">
            <Label htmlFor="profile-name">Name</Label>
            <Input
              id="profile-name"
              value={name}
              maxLength={80}
              required
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "profile-name-error" : undefined}
            />
            <p id="profile-name-error" role={nameError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {nameError ?? ""}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="profile-email">Email</Label>
            <Input id="profile-email" value={user.email} readOnly />
            <p className="text-xs text-muted-foreground">Your email address cannot be changed here.</p>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-timezone">Timezone</Label>
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger id="profile-timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end">
            <Button type="submit">Save profile</Button>
          </div>
        </section>
      </form>

      <Separator />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Workspaces</h2>
        {joined.length === 0 ? (
          <p className="text-sm text-muted-foreground">You are not a member of any workspace.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>WORKSPACE</TableHead>
                <TableHead>ROLE</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {joined.map((workspace) => {
                const lastOwner = workspace.role === "owner" && (ownerCounts[workspace.id] ?? 0) <= 1;
                return (
                  <TableRow key={workspace.id}>
                    <TableCell>
                      <span className="flex items-center gap-2 py-1">
                        <span
                          aria-hidden="true"
                          className="flex size-6 items-center justify-center rounded-md bg-primary-subtle text-[11px] font-semibold text-primary-strong"
                        >
                          {workspace.initials}
                        </span>
                        <span className="font-medium">{workspace.name}</span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <Lozenge>{workspace.role === "owner" ? "Owner" : "Member"}</Lozenge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={lastOwner}
                        title={lastOwner ? "The last owner cannot leave the workspace" : undefined}
                        onClick={() => {
                          setJoined((list) => list.filter((item) => item.id !== workspace.id));
                          toast.success(`You left ${workspace.name}`);
                        }}
                      >
                        Leave workspace
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}

export { ProfileForm };
