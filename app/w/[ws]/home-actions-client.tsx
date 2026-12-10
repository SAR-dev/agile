"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Header actions for the Home page. Feedback only in the prototype; nothing is persisted. */
export function HomeActions() {
  const t = useTranslations("home");
  return (
    <Button onClick={() => toast.success(t("quickCreate"), { description: t("quickCreateDescription") })}>
      <Plus className="size-4" aria-hidden="true" />
      {t("quickCreate")}
    </Button>
  );
}
