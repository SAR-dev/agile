"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageCard } from "@/components/wiki/page-card";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import type { TreePage } from "./space-tree-client";
import { SpaceTreeClient } from "./space-tree-client";

export type OverviewPage = TreePage & {
  excerpt: string;
  author: string;
  authorId: string;
  updated: string;
};

type SpaceOverviewClientProps = {
  workspaceSlug: string;
  spaceKey: string;
  spaceName: string;
  description: string;
  pages: OverviewPage[];
  canManage: boolean;
};

const TEMPLATES: WikiTemplate[] = [
  { id: "blank", title: "Blank page", description: "Start from an empty canvas.", icon: "page" },
  { id: "meeting", title: "Meeting notes", description: "Attendees, agenda and action items.", icon: "meeting" },
  { id: "retro", title: "Sprint retro", description: "What went well, what did not, next steps.", icon: "meeting" },
  { id: "spec", title: "Spec", description: "Problem, proposed design and open questions.", icon: "page" },
  { id: "decision", title: "Decision record", description: "Context, options and the final call.", icon: "decision" },
];

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function SpaceOverviewClient({ workspaceSlug, spaceKey, spaceName, description, pages, canManage }: SpaceOverviewClientProps) {
  const router = useRouter();
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [createOpen, setCreateOpen] = React.useState(false);
  const [templateId, setTemplateId] = React.useState("blank");

  const topLevel = pages.filter((page) => !page.parentId && !page.archived);
  const recent = [...pages]
    .filter((page) => !page.archived)
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, 3);

  const createPage = () => {
    setCreateOpen(false);
    router.push(`${base}/new/edit?template=${templateId}`);
    toast.success(`New ${templateId === "blank" ? "page" : `${templateId} page`} started`);
  };

  const card = (page: OverviewPage) => (
    <PageCard
      key={page.id}
      title={page.title}
      excerpt={page.excerpt}
      author={page.author}
      authorId={page.authorId}
      updatedAt={page.updated}
      onOpen={() => router.push(`${base}/${page.id}`)}
    />
  );

  return (
    <div className="flex gap-6 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className={SECTION_TITLE}>Pages</p>
        <SpaceTreeClient workspaceSlug={workspaceSlug} spaceKey={spaceKey} pages={pages} className="mt-2" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <PageHeader
          title={spaceName}
          meta={`${spaceKey} · ${pages.filter((page) => !page.archived).length} pages`}
          actions={
            <>
              {canManage ? (
                <Button variant="secondary" onClick={() => router.push(`${base}/settings`)}>
                  Space settings
                </Button>
              ) : null}
              <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogTrigger asChild>
                  <Button>Create page</Button>
                </DialogTrigger>
                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Create a page</DialogTitle>
                    <DialogDescription>Start blank or pick a template to set the structure.</DialogDescription>
                  </DialogHeader>
                  <TemplatePicker templates={TEMPLATES} selectedId={templateId} onSelect={setTemplateId} />
                  <DialogFooter>
                    <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={createPage}>Create page</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          }
        />
        <p className="max-w-[760px] text-sm text-muted-foreground">{description || "No description yet."}</p>

        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>Top-level pages</h2>
          {topLevel.length ? (
            <div className="grid gap-3 sm:grid-cols-2">{topLevel.map(card)}</div>
          ) : (
            <EmptyState
              title="No pages in this space yet."
              action={
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  Create page
                </Button>
              }
            />
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className={SECTION_TITLE}>Recently updated</h2>
          {recent.length ? (
            <div className="grid gap-3 sm:grid-cols-2">{recent.map(card)}</div>
          ) : (
            <EmptyState title="Recently updated pages will appear here." />
          )}
        </section>
      </div>
    </div>
  );
}
