"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/api";

function InviteForm({ token, email, homeHref }: { token: string; email: string; homeHref: string }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError("Enter your name (1–80 characters).");
      return;
    }
    setPending(true);
    const result = await postJson<{ workspaceId: string }>("/api/auth/invite", { token, name: trimmed });
    setPending(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setError(null);
    router.push(homeHref);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="grid gap-1.5">
        <Label htmlFor="invite-email">Email</Label>
        <Input id="invite-email" value={email} readOnly aria-describedby="invite-email-note" />
        <p id="invite-email-note" className="text-xs text-muted-foreground">
          Your email comes from the invitation and cannot be changed.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="invite-name">Your name</Label>
        <Input
          id="invite-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          placeholder="Full name"
          maxLength={80}
          required
          autoComplete="name"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "invite-name-error" : undefined}
        />
        <p id="invite-name-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {error ?? ""}
        </p>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        Join workspace
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <a className="text-primary underline-offset-4 hover:underline" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>
          Sign in with an email code
        </a>{" "}
        to join.
      </p>
    </form>
  );
}

export { InviteForm };
