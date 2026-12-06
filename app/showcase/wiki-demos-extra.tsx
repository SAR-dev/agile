"use client";

import * as React from "react";
import { toast } from "sonner";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { DraftSavedIndicator } from "@/components/wiki/draft-saved-indicator";
import type { AccessRole, SpaceMember } from "@/components/wiki/space-access-table";
import { SpaceAccessTable } from "@/components/wiki/space-access-table";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import { VersionList } from "@/components/wiki/version-list";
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
  const [selectedTemplate, setSelectedTemplate] = React.useState("meeting");
  const [members, setMembers] = React.useState<SpaceMember[]>(MEMBERS);

  return (
    <>
      <Section title="Draft state and conflicts">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-3">
          <DraftSavedIndicator state="saved" savedAt="10:42" />
          <DraftSavedIndicator state="saving" />
          <DraftSavedIndicator state="unsaved" />
        </div>
        <ConflictBanner
          editedAt="2 minutes ago"
          editorName="Rafi Sayed"
          onViewTheirVersion={() => toast.success("Opening their version")}
          onCopyMyChanges={() => toast.success("Your changes copied")}
          onOverwrite={() => toast.error("Draft overwritten", { action: { label: "Undo", onClick: () => undefined } })}
        />
      </Section>

      <Section title="Template picker">
        <TemplatePicker
          templates={TEMPLATES}
          selectedId={selectedTemplate}
          onSelect={(id) => {
            setSelectedTemplate(id);
            toast.success(`Template selected: ${id}`);
          }}
        />
      </Section>

      <Section title="Versions and diff">
        <VersionList
          versions={VERSIONS}
          onRestore={(id) => toast.success(`Restored ${id}`)}
          onCompare={(id) => toast.success(`Comparing ${id} with the current version`)}
        />
        <DiffViewer before={BEFORE} after={AFTER} title="Version 3 → Version 4" />
      </Section>

      <Section title="Space access">
        <SpaceAccessTable
          members={members}
          onChange={(id: string, role: AccessRole) => {
            setMembers((current) => current.map((member) => (member.id === id ? { ...member, role } : member)));
            toast.success(`Access updated to ${role}`);
          }}
          onRemove={(id) => {
            setMembers((current) => current.filter((member) => member.id !== id));
            toast.success("Member removed");
          }}
          onInvite={() => toast.success("Invite link copied")}
        />
      </Section>
    </>
  );
}
