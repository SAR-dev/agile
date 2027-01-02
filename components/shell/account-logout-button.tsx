"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { postJson } from "@/lib/client/api";

/** Log out entry at the foot of the account sidebar. */
export function AccountLogoutButton() {
  const t = useTranslations("auth");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (pending) return;
        setPending(true);
        void postJson("/api/auth/logout", {})
          .then((result) => {
            if (!result.ok) {
              setPending(false);
              toast.error(result.error.message);
              return;
            }
            router.push("/login");
            router.refresh();
          })
          .catch(() => setPending(false));
      }}
      className="flex h-[30px] w-full shrink-0 items-center gap-2 rounded-md px-2.5 text-sm text-rail-foreground transition-colors hover:bg-accent side-narrow:size-8 side-narrow:justify-center side-narrow:px-0"
    >
      <LogOut aria-hidden="true" className="size-4 shrink-0" />
      <span className="truncate side-narrow:sr-only">{t("logOut")}</span>
    </button>
  );
}
