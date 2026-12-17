"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { DraftSavedIndicator } from "@/components/wiki/draft-saved-indicator";
import { PageEditor } from "@/components/wiki/editor/page-editor";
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

const EDITOR_TOOLS_CONTENT = `<p style="text-align: center"><mark data-color="#fef08a" style="background-color: #fef08a">Centered and highlighted</mark></p><table><tbody><tr><th><p>Name</p></th><th><p>Value</p></th></tr><tr><td><p>Alpha</p></td><td><p>1</p></td></tr><tr><td><p>Beta</p></td><td><p>2</p></td></tr></tbody></table><p>Type <code>/</code> for commands, <code>@</code> to mention, <code>#</code> to link an issue, <code>:</code> for an emoji.</p>`;

const DEMO_MEMBERS = [
  { userId: "11111111-1111-4111-8111-111111111111", name: "Ana Novak" },
  { userId: "22222222-2222-4222-8222-222222222222", name: "Kenji Tanaka" },
  { userId: "33333333-3333-4333-8333-333333333333", name: "Rafi Sayed" },
];

const DEMO_ISSUES = [
  { projectKey: "DEMO", number: 1, title: "Login page returns 500", status: "todo" },
  { projectKey: "DEMO", number: 2, title: "Board columns overflow on mobile", status: "in_progress" },
  { projectKey: "DEMO", number: 3, title: "Export sprint report as CSV", status: "done" },
];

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
      <Section title={t("sectionDraftConflicts")} group="wiki">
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

      <Section title={t("sectionTemplatePicker")} group="wiki">
        <TemplatePicker
          templates={TEMPLATES}
          selectedId={selectedTemplate}
          onSelect={(id) => {
            setSelectedTemplate(id);
            toast.success(t("templateSelected", { id }));
          }}
        />
      </Section>

      <Section title={t("sectionVersions")} group="wiki">
        <VersionList
          versions={VERSIONS}
          onRestore={(id) => toast.success(t("restored", { id }))}
          onCompare={(id) => toast.success(t("comparing", { id }))}
        />
        <DiffViewer before={BEFORE} after={AFTER} title={t("diffTitle")} />
      </Section>

      <Section title={t("sectionSpaceAccess")} group="wiki">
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

      <Section title={t("sectionEditorTools")} group="wiki">
        <div className="flex max-w-2xl flex-col gap-2">
          <p className="text-xs text-muted-foreground">{t("editorToolsCaption")}</p>
          <PageEditor
            content={EDITOR_TOOLS_CONTENT}
            onChange={() => undefined}
            onPickIssue={async () => DEMO_ISSUES[0] ?? null}
            onSearchIssues={async (query) =>
              DEMO_ISSUES.filter((issue) =>
                `${issue.projectKey}-${issue.number} ${issue.title}`.toLowerCase().includes(query.toLowerCase()),
              )
            }
            onSearchMembers={async (query) => DEMO_MEMBERS.filter((member) => member.name.toLowerCase().includes(query.toLowerCase()))}
          />
        </div>
      </Section>

      <MeetingsShowcase />
    </>
  );
}
