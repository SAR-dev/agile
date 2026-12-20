"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { removeSpaceMemberAction, setSpaceMemberAction } from "@/app/actions/wiki-spaces";
import { Button } from "@/components/ui/button";
import { type AccessRole, SpaceAccessTable, type SpaceMember } from "@/components/wiki/space-access-table";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./settings-section";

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
  const tw = useTranslations("wiki");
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
    <SettingsSection
      id="settings-access"
      title={t("access")}
      flush
      action={
        canManage ? (
          <Button type="button" size="sm" variant="secondary" asChild>
            <Link href={`/w/${workspaceSlug}/settings/members`}>
              <UserPlus className="size-4" /> {tw("invite")}
            </Link>
          </Button>
        ) : null
      }
    >
      <SpaceAccessTable
        title={null}
        members={props.members}
        onChange={canManage ? (id: string, role: AccessRole) => setMemberRole(id, role) : undefined}
        onRemove={canManage ? (id) => removeMember(id) : undefined}
        className={cn(
          "gap-0 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4",
          canManage ? undefined : "pointer-events-none opacity-60",
        )}
      />
    </SettingsSection>
  );
}
