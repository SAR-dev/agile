import Link from "next/link";
import { useTranslations } from "next-intl";
import { NoAccessPage } from "@/components/system/no-access-page";
import { Button } from "@/components/ui/button";

export default function NoAccess() {
  const t = useTranslations("auth");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-5">
      <NoAccessPage title={t("noWorkspaceAccess")} description={t("noWorkspaceAccessDescription")} className="w-full max-w-lg" />
      <Button variant="link" asChild>
        <Link href="/login">{t("signOut")}</Link>
      </Button>
    </main>
  );
}
