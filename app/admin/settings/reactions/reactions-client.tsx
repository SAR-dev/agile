"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { adminSetReactionEmojisAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_REACTION_EMOJIS, REACTION_EMOJI_PALETTE } from "@/lib/projects/reaction-emojis";
import { cn } from "@/lib/utils";
import { useAdminAction } from "../../use-admin-action";

type WorkspaceOption = { slug: string; name: string };
type ProjectRow = { key: string; name: string; archived: boolean; emojis: string[] };

/**
 * System-plane editor for the comment reaction emojis of every project,
 * workspace by workspace. The workspace switch navigates (?ws=) so the server
 * re-reads the tenant tables; each project saves on its own.
 */
export function AdminReactionsClient({
  workspaces,
  selectedSlug,
  workspaceId,
  projects,
}: {
  workspaces: WorkspaceOption[];
  selectedSlug: string | null;
  workspaceId: string | null;
  projects: ProjectRow[];
}) {
  const t = useTranslations("admin");
  const router = useRouter();

  if (!workspaceId || workspaces.length === 0) return <EmptyState title={t("reactionsNoWorkspaces")} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Label htmlFor="reactions-workspace" className="text-sm font-medium">
          {t("workspace")}
        </Label>
        <Select
          value={selectedSlug ?? workspaces[0].slug}
          onValueChange={(value) => router.push(`/admin/settings/reactions?ws=${encodeURIComponent(value)}`)}
        >
          <SelectTrigger id="reactions-workspace" className="w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {workspaces.map((workspace) => (
              <SelectItem key={workspace.slug} value={workspace.slug}>
                {workspace.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {projects.length === 0 ? (
        <EmptyState title={t("reactionsNoProjects")} />
      ) : (
        <div className="flex flex-col gap-4">
          {projects.map((project) => (
            // Keyed by workspace too: the same project key can exist in two
            // workspaces, and saved selection must not leak across them.
            <ProjectReactionEditor key={`${workspaceId}-${project.key}`} workspaceId={workspaceId} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectReactionEditor({ workspaceId, project }: { workspaceId: string; project: ProjectRow }) {
  const t = useTranslations("admin");
  const { run, pending } = useAdminAction();
  const [saved, setSaved] = React.useState(project.emojis);
  const [selected, setSelected] = React.useState(project.emojis);
  const dirty = selected.join(" ") !== saved.join(" ");

  const toggle = (emoji: string) => {
    setSelected((current) => {
      if (current.includes(emoji)) return current.length <= 1 ? current : current.filter((item) => item !== emoji);
      return current.length >= MAX_REACTION_EMOJIS ? current : [...current, emoji];
    });
  };

  const save = () => {
    run(
      () => adminSetReactionEmojisAction({ workspaceId, key: project.key, emojis: selected }),
      t("reactionEmojisSaved"),
      () => {
        setSaved(selected);
      },
    );
  };

  const headingId = `reaction-emojis-${workspaceId}-${project.key}`;

  return (
    <section className="rounded-lg border border-border bg-card p-4" aria-labelledby={headingId} aria-busy={pending || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="flex items-baseline gap-2 text-base font-semibold">
          <span className="font-mono text-sm text-muted-foreground">{project.key}</span>
          {project.name}
        </h2>
        {project.archived ? <Lozenge tone="danger">{t("archived")}</Lozenge> : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("reactionEmojisHint")}</p>
      <fieldset disabled={pending} className="m-0 mt-3 min-w-0 border-0 p-0">
        <legend className="sr-only">{t("reactionEmojiPalette")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {REACTION_EMOJI_PALETTE.map((emoji) => {
            const active = selected.includes(emoji);
            const atLimit = !active && selected.length >= MAX_REACTION_EMOJIS;
            return (
              <button
                key={emoji}
                type="button"
                aria-pressed={active}
                aria-label={t("reactWithEmoji", { emoji })}
                disabled={atLimit}
                onClick={() => toggle(emoji)}
                className={cn(
                  "flex size-10 items-center justify-center rounded-md border text-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                  active ? "border-primary/30 bg-primary-subtle text-primary-strong" : "border-border bg-background hover:bg-accent",
                  atLimit && "opacity-40",
                )}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("reactionEmojisLimit", { min: 1, max: MAX_REACTION_EMOJIS, count: selected.length })}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1" aria-hidden="true">
            {selected.map((emoji) => (
              <span
                key={emoji}
                className="flex size-8 items-center justify-center rounded-full border border-border bg-background text-base"
              >
                {emoji}
              </span>
            ))}
          </div>
          <Button type="button" size="sm" disabled={pending || !dirty} onClick={save}>
            {t("saveReactionEmojis")}
          </Button>
        </div>
      </fieldset>
    </section>
  );
}
