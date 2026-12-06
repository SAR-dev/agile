import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate, mockApi } from "@/lib/mock/api";
import { ProjectsClient } from "./projects-client";

export const instant = false;

export default async function ProjectsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const [projects, people] = await Promise.all([mockApi.projects(workspace.id), mockApi.people()]);

  const rows = projects.map((project) => {
    const sprint = project.sprints.find((item) => item.state === "active");
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      archived: project.archived,
      starred: project.starred,
      lead: { id: project.lead.id, name: project.lead.name },
      sprint: sprint ? { name: sprint.name, pointsCompleted: sprint.pointsCompleted, pointsCommitted: sprint.pointsCommitted } : null,
      openIssues: project.openIssues,
      lastUpdated: formatDate(project.lastUpdated),
    };
  });
  const leads = people.map((person) => ({ id: person.id, name: person.name }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.initials, role: workspace.role }}
      section="projects"
      breadcrumb={[workspace.name, "Projects"]}
    >
      <ProjectsClient rows={rows} leads={leads} role={workspace.role} base={`/w/${workspace.slug}`} />
    </AppFrame>
  );
}
