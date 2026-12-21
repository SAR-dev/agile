import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { findUserById } from "@/lib/auth/user";
import { getCtx } from "@/lib/permissions/ctx";
import * as preferencesService from "@/lib/preferences/service";
import { avatarSrc } from "@/lib/profile/avatar";
import { getProfileDetails } from "@/lib/profile/member";
import { ProfileDetailsForm } from "./profile-details-form";
import { ProfileForm } from "./profile-form";

export const instant = false;

export default async function ProfilePage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const user = await findUserById(ctx.userId);
  if (!user) notFound();

  const preferences = await preferencesService.listPreferences(ctx);
  const locale = await getLocale();
  const [t, nav] = await Promise.all([getTranslations("account"), getTranslations("nav")]);

  return (
    <>
      <ShellBreadcrumb items={[nav("account"), nav("profile")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title={nav("profile")} meta={t("profileMeta")} />
        <ProfileForm
          user={{ id: user.id, name: user.name, email: user.email }}
          initialTimezone={preferences.timezone}
          initialLocale={preferences.locale ?? locale}
          initialProjectLanding={preferences.projectLanding}
          initialAvatarSrc={avatarSrc(user.id, user.avatarKey)}
        />
        <ProfileDetailsForm initial={await getProfileDetails(user.id)} />
      </div>
    </>
  );
}
