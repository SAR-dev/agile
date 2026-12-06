import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { mockApi } from "@/lib/mock/api";
import { ProfileForm } from "./profile-form";

export default async function ProfilePage() {
  const [user, workspaces] = await Promise.all([mockApi.currentUser(), mockApi.workspaces()]);
  const frameWorkspace = workspaces[0] ?? { slug: "acme", name: "Workspace", initials: "WS" };

  const ownerCounts: Record<string, number> = {};
  for (const workspace of workspaces) {
    const members = await mockApi.members(workspace.id);
    ownerCounts[workspace.id] = members.filter((member) => member.role === "owner").length;
  }

  return (
    <AppFrame workspace={frameWorkspace} section="account" accountPage="profile" breadcrumb={["Account", "Profile"]}>
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Profile" meta="Your account details" />
        <ProfileForm user={user} workspaces={workspaces} ownerCounts={ownerCounts} />
      </div>
    </AppFrame>
  );
}
