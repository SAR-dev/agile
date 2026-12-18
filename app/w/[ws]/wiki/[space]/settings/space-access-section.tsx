"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { removeSpaceMemberAction, setSpaceMemberAction } from "@/app/actions/wiki-spaces";
import { type AccessRole, SpaceAccessTable, type SpaceMember } from "@/components/wiki/space-access-table";
import { SECTION_TITLE } from "./space-settings-shared";

type SpaceAccessSectionProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  members: SpaceMember[];
  canManage: boolean;
};

export function SpaceAccessSection(props: SpaceAccessSectionProps) {
  const { workspaceSlug, workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const terr = useTranslations("errors");

  const setMemberRole = async (id: string, role: AccessRole): Promise<boolean> => {
    try {
      const result = await setSpaceMemberAction({ workspaceId, spaceKey, userId: id, access: role });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        router.refresh();
        return false;
      }
      toast.success(t("accessUpdated"));
      router.refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      router.refresh();
      return false;
    }
  };

  const removeMember = async (id: string): Promise<boolean> => {
    try {
      const result = await removeSpaceMemberAction({ workspaceId, spaceKey, userId: id });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return false;
      }
      toast.success(t("memberRemoved"));
      router.refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>{t("access")}</h2>
      <SpaceAccessTable
        title={null}
        members={props.members}
        onChange={canManage ? (id: string, role: AccessRole) => setMemberRole(id, role) : undefined}
        onRemove={canManage ? (id) => removeMember(id) : undefined}
        onInvite={canManage ? () => router.push(`/w/${workspaceSlug}/settings/members`) : undefined}
        className={canManage ? undefined : "pointer-events-none opacity-60"}
      />
    </section>
  );
}
