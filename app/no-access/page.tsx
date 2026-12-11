import Link from "next/link";
import { useTranslations } from "next-intl";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { NoAccessPage } from "@/components/system/no-access-page";
import { Button } from "@/components/ui/button";

export default function NoAccess() {
  const t = useTranslations("auth");
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteNavbar signedIn />
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-5">
        <NoAccessPage title={t("noWorkspaceAccess")} description={t("noWorkspaceAccessDescription")} className="w-full max-w-lg" />
        <Button variant="link" asChild>
          <Link href="/login">{t("signOut")}</Link>
        </Button>
      </main>
    </div>
  );
}
