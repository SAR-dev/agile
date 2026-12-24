"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { DraftSavedIndicator } from "@/components/wiki/draft-saved-indicator";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { type AccessRole, SpaceAccessTable, type SpaceMember } from "@/components/wiki/space-access-table";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import { VersionList } from "@/components/wiki/version-list";

/**
 * Self-contained wiki demos shared by the /showcase catalogue and the
 * marketing landing page (real components, local state, demo data only).
 */

const TEMPLATES: WikiTemplate[] = [
  { id: "meeting", title: "Meeting notes", description: "Attendees, agenda, notes and action items.", icon: "meeting" },
  { id: "decision", title: "Decision record", description: "Context, options and the final call.", icon: "decision" },
  { id: "roadmap", title: "Project roadmap", description: "Milestones, owners and open risks.", icon: "roadmap" },
  { id: "blank", title: "Blank page", description: "Start from an empty canvas.", icon: "page" },
];

const VERSIONS = [
  { id: "v4", label: "Version 4", savedAt: "Today, 10:42", author: "Rafi Sayed", summary: "Added the access section", current: true },
  { id: "v3", label: "Version 3", savedAt: "Yesterday, 16:08", author: "Ana Novak", summary: "Updated the API contract" },
  { id: "v2", label: "Version 2", savedAt: "Dec 2, 09:15", author: "Kenji Tanaka", summary: "Initial draft" },
];

const MEMBERS: SpaceMember[] = [
  { id: "u1", name: "Rafi Sayed", email: "rafi@example.com", role: "admin" },
  { id: "u2", name: "Ana Novak", email: "ana@example.com", role: "edit" },
  { id: "u3", name: "Kenji Tanaka", email: "kenji@example.com", role: "view" },
];

const EDITOR_TOOLS_CONTENT = `<p style="text-align: center"><mark>Centered and highlighted</mark></p><table><tbody><tr><th><p>Name</p></th><th><p>Value</p></th></tr><tr><td><p>Alpha</p></td><td><p>1</p></td></tr><tr><td><p>Beta</p></td><td><p>2</p></td></tr></tbody></table><p>Type <code>/</code> for commands, <code>@</code> to mention, <code>#</code> to link an ticket, <code>:</code> for an emoji.</p>`;

const DEMO_MEMBERS = [
  { userId: "11111111-1111-4111-8111-111111111111", name: "Ana Novak" },
  { userId: "22222222-2222-4222-8222-222222222222", name: "Kenji Tanaka" },
  { userId: "33333333-3333-4333-8333-333333333333", name: "Rafi Sayed" },
];

const DEMO_TICKETS = [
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

/** Draft save states plus the conflict banner an overlapping edit raises. */
export function ConflictDemo() {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <div className="flex flex-col gap-3">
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
    </div>
  );
}

/** Template chooser with a selected state. */
export function TemplateDemo() {
  const t = useTranslations("showcase.wikiExtra");
  const [selected, setSelected] = React.useState("meeting");
  return (
    <TemplatePicker
      templates={TEMPLATES}
      selectedId={selected}
      onSelect={(id) => {
        setSelected(id);
        toast.success(t("templateSelected", { id }));
      }}
    />
  );
}

/** Version history beside the diff of two versions. */
export function VersionsDemo() {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="lg:w-80">
        <VersionList
          versions={VERSIONS}
          onRestore={(id) => toast.success(t("restored", { id }))}
          onCompare={(id) => toast.success(t("comparing", { id }))}
        />
      </div>
      <div className="min-w-0 flex-1">
        <DiffViewer before={BEFORE} after={AFTER} title={t("diffTitle")} />
      </div>
    </div>
  );
}

/** Space access table with editable roles. */
export function SpaceAccessDemo() {
  const t = useTranslations("showcase.wikiExtra");
  const tw = useTranslations("wiki");
  const [members, setMembers] = React.useState<SpaceMember[]>(MEMBERS);
  const roleLabels: Record<AccessRole, string> = {
    admin: tw("spaceRoleAdmin"),
    edit: tw("spaceRoleEdit"),
    view: tw("spaceRoleView"),
  };
  return (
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
  );
}

/** The wiki editor with its tools and the ticket/member pickers wired to demo data. */
export function EditorToolsDemo() {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <p className="text-xs text-muted-foreground">{t("editorToolsCaption")}</p>
      <PageEditor
        content={EDITOR_TOOLS_CONTENT}
        onChange={() => undefined}
        onPickTicket={async () => DEMO_TICKETS[0] ?? null}
        onSearchTickets={async (query) =>
          DEMO_TICKETS.filter((ticket) =>
            `${ticket.projectKey}-${ticket.number} ${ticket.title}`.toLowerCase().includes(query.toLowerCase()),
          )
        }
        onSearchMembers={async (query) => DEMO_MEMBERS.filter((member) => member.name.toLowerCase().includes(query.toLowerCase()))}
      />
    </div>
  );
}
