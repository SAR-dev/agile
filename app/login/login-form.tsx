"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Email is never checked against an account list: the response is always the same. */
function LoginForm({ notice }: { notice?: string }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!value) return;
    router.push(`/login/code?email=${encodeURIComponent(value)}`);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      {notice ? (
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
      <Button type="submit" className="w-full">
        Continue
      </Button>
    </form>
  );
}

export { LoginForm };
