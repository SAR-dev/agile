import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { mockApi } from "@/lib/mock/api";
import { ProjectSettingsContent } from "./project-settings-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function ProjectSettingsPage({ params }: Props) {
  const { ws, key } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();
  const people = (await mockApi.members(workspace.id)).map((member) => member.person);

  return (
    <AppFrame
      workspace={workspace}
      section="project-settings"
      breadcrumb={[workspace.name, project.key, "Settings"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader title="Project settings" meta={project.key} />
        <ProjectSettingsContent project={project} people={people} canArchive={workspace.role === "owner"} />
      </div>
    </AppFrame>
  );
}
