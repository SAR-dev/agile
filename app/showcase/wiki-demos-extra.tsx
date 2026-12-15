"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { DraftSavedIndicator } from "@/components/wiki/draft-saved-indicator";
import type { AccessRole, SpaceMember } from "@/components/wiki/space-access-table";
import { SpaceAccessTable } from "@/components/wiki/space-access-table";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import { VersionList } from "@/components/wiki/version-list";
import { MeetingsShowcase } from "./meetings-demos";
import { Section } from "./section";

const TEMPLATES: WikiTemplate[] = [
  { id: "meeting", title: "Meeting notes", description: "Attendees, agenda, notes and action items.", icon: "meeting" },
  { id: "decision", title: "Decision record", description: "Context, options and the final call.", icon: "decision" },
  { id: "roadmap", title: "Project roadmap", description: "Milestones, owners and open risks.", icon: "roadmap" },
  { id: "blank", title: "Blank page", description: "Start from an empty canvas.", icon: "page" },
];

const VERSIONS = [
  { id: "v4", label: "Version 4", savedAt: "today, 10:42", author: "Rafi Sayed", summary: "Added the access section", current: true },
  { id: "v3", label: "Version 3", savedAt: "yesterday, 16:08", author: "Ana Novak", summary: "Updated the API contract" },
  { id: "v2", label: "Version 2", savedAt: "Dec 2, 09:15", author: "Kenji Tanaka", summary: "Initial draft" },
];

const MEMBERS: SpaceMember[] = [
  { id: "u1", name: "Rafi Sayed", email: "rafi@example.com", role: "admin" },
  { id: "u2", name: "Ana Novak", email: "ana@example.com", role: "edit" },
  { id: "u3", name: "Kenji Tanaka", email: "kenji@example.com", role: "view" },
];

let mermaidReady: Promise<typeof import("mermaid").default> | null = null;

/** Load mermaid once (client chunk) with strict security: labels are escaped, no click/interaction handlers. */
function loadMermaid() {
  if (!mermaidReady) {
    mermaidReady = import("mermaid")
      .then((m) => {
        // htmlLabels off: SVG-as-image cannot render foreignObject HTML labels.
        m.default.initialize({ startOnLoad: false, securityLevel: "strict", flowchart: { htmlLabels: false } });
        return m.default;
      })
      .catch((err: unknown) => {
        // Don't cache a failed load forever: the next block may retry.
        mermaidReady = null;
        throw err;
      });
  }
  return mermaidReady;
}

/** Inline parse/render failure for a diagram block: message plus the offending source, never a page crash. */
function MermaidErrorState({ message, source }: { message: string; source: string }) {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <Alert variant="destructive" data-slot="mermaid-error">
      <div className="min-w-0">
        <AlertTitle>{t("mermaidErrorTitle")}</AlertTitle>
        <AlertDescription>
          <p className="break-words">{message}</p>
          <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre">{source}</pre>
        </AlertDescription>
      </div>
    </Alert>
  );
}

/**
 * Mermaid diagram block: preview mode renders the source; source-edit mode
 * shows the text with an inline error state on bad syntax. The SVG is shown
 * via an `<img>` data URI: SVG-as-image runs no script and its own `<style>`
 * applies only inside the image, so Mermaid's class-based styling survives
 * without ever injecting markup into the page (inline SVG would need its
 * style/class stripped, leaving unstyled black shapes).
 */
function MermaidBlock({ initialSource }: { initialSource: string }) {
  const t = useTranslations("showcase.wikiExtra");
  const reactId = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const [source, setSource] = React.useState(initialSource);
  const [draft, setDraft] = React.useState(initialSource);
  const [editing, setEditing] = React.useState(false);
  const [svg, setSvg] = React.useState<{ src: string; width: number; height: number } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadMermaid()
      .then(async (mermaid) => {
        const rendered = await mermaid.render(`mermaid-${reactId}`, source);
        if (!cancelled) {
          // SVG-as-image has no intrinsic size (mermaid emits width="100%"), so
          // pin width/height from the viewBox or the diagram collapses.
          const vb = rendered.svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/);
          setSvg({
            src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`,
            width: vb ? Number(vb[1]) : 640,
            height: vb ? Number(vb[2]) : 200,
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const firstLine = err instanceof Error ? err.message.split("\n")[0] : undefined;
          setError(firstLine?.trim() ? firstLine : "Mermaid render failed");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, reactId]);

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3" data-slot="mermaid-block">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{t("mermaidPreview")}</span>
        <span className="flex-1" />
        {editing ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSource(draft);
                setEditing(false);
              }}
            >
              {t("mermaidApply")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              {t("mermaidPreview")}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setDraft(source);
              setEditing(true);
            }}
          >
            {t("mermaidEditSource")}
          </Button>
        )}
      </div>
      {editing ? (
        <Textarea
          aria-label={t("mermaidSource")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={5}
          className="font-mono text-xs"
          spellCheck={false}
        />
      ) : loading ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">{t("mermaidLoading")}</span>
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error ? (
        <MermaidErrorState message={error} source={source} />
      ) : svg ? (
        <div className="overflow-x-auto">
          <img
            src={svg.src}
            width={svg.width}
            height={svg.height}
            alt={[...source.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).join(", ") || t("mermaidPreview")}
            className="h-auto max-w-full"
          />
        </div>
      ) : null}
    </div>
  );
}

const BEFORE = [
  "The wiki page is visible to all members.",
  "Drafts are saved every 30 seconds.",
  "Admins can restore a previous version.",
].join("\n");

const AFTER = [
  "The wiki page is visible to space members.",
  "Drafts are saved every 15 seconds.",
  "New: conflicts are shown before publishing.",
  "Admins can restore a previous version.",
].join("\n");

export function WikiDemosExtra() {
  const t = useTranslations("showcase.wikiExtra");
  const tw = useTranslations("wiki");
  const [selectedTemplate, setSelectedTemplate] = React.useState("meeting");
  const [members, setMembers] = React.useState<SpaceMember[]>(MEMBERS);
  const roleLabels: Record<AccessRole, string> = {
    admin: tw("spaceRoleAdmin"),
    edit: tw("spaceRoleEdit"),
    view: tw("spaceRoleView"),
  };

  return (
    <>
      <Section title={t("sectionDraftConflicts")}>
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-3">
          <DraftSavedIndicator state="saved" savedAt="10:42" />
          <DraftSavedIndicator state="saving" />
          <DraftSavedIndicator state="unsaved" />
        </div>
        <ConflictBanner
          editedAt={t("minutesAgo", { count: 2 })}
          editorName="Rafi Sayed"
          onViewTheirVersion={() => toast.success(t("openingTheirVersion"))}
          onCopyMyChanges={() => toast.success(t("changesCopied"))}
          onOverwrite={() => toast.error(t("draftOverwritten"), { action: { label: t("undo"), onClick: () => undefined } })}
        />
      </Section>

      <Section title={t("sectionTemplatePicker")}>
        <TemplatePicker
          templates={TEMPLATES}
          selectedId={selectedTemplate}
          onSelect={(id) => {
            setSelectedTemplate(id);
            toast.success(t("templateSelected", { id }));
          }}
        />
      </Section>

      <Section title={t("sectionVersions")}>
        <VersionList
          versions={VERSIONS}
          onRestore={(id) => toast.success(t("restored", { id }))}
          onCompare={(id) => toast.success(t("comparing", { id }))}
        />
        <DiffViewer before={BEFORE} after={AFTER} title={t("diffTitle")} />
      </Section>

      <Section title={t("sectionSpaceAccess")}>
        <SpaceAccessTable
          members={members}
          onChange={(id: string, role: AccessRole) => {
            setMembers((current) => current.map((member) => (member.id === id ? { ...member, role } : member)));
            toast.success(t("accessUpdatedTo", { role: roleLabels[role] }));
          }}
          onRemove={(id) => {
            setMembers((current) => current.filter((member) => member.id !== id));
            toast.success(t("memberRemoved"));
          }}
          onInvite={() => toast.success(t("inviteLinkCopied"))}
        />
      </Section>

      <Section title={t("sectionMermaid")} nav={t("sectionMermaidNav")}>
        <div className="grid max-w-2xl gap-3">
          <p className="text-sm text-muted-foreground">{t("mermaidHint")}</p>
          <MermaidBlock
            initialSource={"flowchart LR\n  A[Login] --> B{Session valid?}\n  B -->|yes| C[Board]\n  B -->|no| D[Sign in again]"}
          />
          <MermaidBlock initialSource={"flowchart LR\n  A[Broken\n  A -->"} />
        </div>
      </Section>

      <MeetingsShowcase />
    </>
  );
}
