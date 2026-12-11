"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/client/api";

/** Top-bar sign-out: revokes the session server-side, then returns to /login. */
export function SignOutButton() {
  const router = useRouter();
  const t = useTranslations("auth");
  const [pending, setPending] = React.useState(false);

  const signOut = async () => {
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
    <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => void signOut()} aria-label={t("signOut")}>
      <LogOut className="size-4" aria-hidden="true" />
      <span className="max-sm:sr-only">{t("signOut")}</span>
    </Button>
  );
}
