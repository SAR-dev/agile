"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { PageCard } from "@/components/wiki/page-card";
import { SpaceCard } from "@/components/wiki/space-card";
import { cn } from "@/lib/utils";
import { type PageItem, type SpaceItem, WikiHomeActions } from "./wiki-home-actions";

type WikiHomeClientProps = {
  workspaceSlug: string;
  spaces: SpaceItem[];
  pages: PageItem[];
  currentUser: string;
  currentUserId: string;
  isOwner: boolean;
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function WikiHomeClient({ workspaceSlug, spaces, pages, currentUser, currentUserId, isOwner }: WikiHomeClientProps) {
  const router = useRouter();
  const [stars, setStars] = React.useState<ReadonlySet<string>>(
    () => new Set(spaces.filter((space) => space.starred).map((space) => space.id)),
  );

  const toggleStar = (space: SpaceItem) => {
    const wasStarred = stars.has(space.id);
    setStars((current) => {
      const next = new Set(current);
      if (wasStarred) next.delete(space.id);
      else next.add(space.id);
      return next;
    });
    toast.success(wasStarred ? `Removed ${space.name} from starred` : `Starred ${space.name}`);
  };

  const openSpace = (spaceKey: string) => router.push(`/w/${workspaceSlug}/wiki/${spaceKey}`);
  const openPage = (pageId: string) => {
    const page = pages.find((item) => item.id === pageId);
    if (page) router.push(`/w/${workspaceSlug}/wiki/${page.spaceKey}/${pageId}`);
  };

  const starredSpaces = spaces.filter((space) => stars.has(space.id));
  const recentPages = [...pages].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 4);
  const drafts = [
    {
      id: "draft-local",
      title: "Session revocation notes",
      excerpt: "Unpublished edits from your last editing session.",
      author: currentUser,
      authorId: currentUserId,
      updated: "just now",
    },
  ];

  return (
    <div className="flex flex-col gap-6 p-5">
      <PageHeader
        title="Wiki"
        meta={`${spaces.length} spaces`}
        actions={<WikiHomeActions workspaceSlug={workspaceSlug} spaces={spaces} pages={pages} isOwner={isOwner} />}
      />

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Spaces</h2>
        {spaces.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {spaces.map((space) => (
              <div key={space.id} className="relative">
                <SpaceCard
                  name={space.name}
                  spaceKey={space.key}
                  description={space.description}
                  pageCount={space.pageCount}
                  updatedAt={space.updated}
                  onOpen={() => openSpace(space.key)}
                />
                <button
                  type="button"
                  aria-label={stars.has(space.id) ? `Unstar ${space.name}` : `Star ${space.name}`}
                  aria-pressed={stars.has(space.id)}
                  onClick={() => toggleStar(space)}
                  className="absolute top-3 right-11 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Star className={cn("size-4", stars.has(space.id) && "fill-current text-primary")} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No spaces yet." />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Starred</h2>
          {starredSpaces.length ? (
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
              {starredSpaces.map((space) => (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => openSpace(space.key)}
                  className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                >
                  <Star className="size-4 text-primary" />
                  <span className="font-medium">{space.name}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{space.key}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="Star a space to find it quickly." />
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>My drafts</h2>
          {drafts.map((draft) => (
            <PageCard
              key={draft.id}
              title={draft.title}
              excerpt={draft.excerpt}
              author={draft.author}
              authorId={draft.authorId}
              updatedAt={draft.updated}
              draft
              onOpen={() => toast.success("Draft opened in the editor")}
            />
          ))}
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Recently updated pages</h2>
        {recentPages.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {recentPages.map((page) => (
              <PageCard
                key={page.id}
                title={page.title}
                excerpt={page.excerpt}
                author={page.author}
                authorId={page.authorId}
                updatedAt={page.updated}
                onOpen={() => openPage(page.id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="Pages you update will show up here." />
        )}
      </section>
    </div>
  );
}
