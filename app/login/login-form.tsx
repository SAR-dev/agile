"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/api";

/** The response never reveals whether the address exists: the API returns one generic message. */
function LoginForm({ notice, next }: { notice?: string; next?: string | null }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!value) return;
    setPending(true);
    const result = await postJson<{ message: string }>("/api/auth/login-code", { email: value });
    setPending(false);
    if (!result.ok) {
      setMessage(
        result.error.code === "rate_limited"
          ? "Too many sign-in codes requested. Wait a moment and try again."
          : "We couldn't send a code. Try again.",
      );
      return;
    }
    // Success is silent: the code page is the feedback, and showing whether an
    // address exists would defeat the API's generic response.
    const target = next ? `&next=${encodeURIComponent(next)}` : "";
    router.push(`/login/code?email=${encodeURIComponent(value)}${target}`);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      {message ? (
        <p role="status" className="text-xs text-muted-foreground">
          {message}
        </p>
      ) : notice ? (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          placeholder="you@company.com"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Continue"}
      </Button>
    </form>
  );
}

export { LoginForm };
