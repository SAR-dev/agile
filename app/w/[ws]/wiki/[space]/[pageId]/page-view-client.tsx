"use client";

import { Download, FileArchive, FileText, Image as ImageIcon, Paperclip } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { AiPreviewCard } from "@/components/ai/ai-preview-card";
import { SparklesButton } from "@/components/ai/sparkles-button";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { UserAvatar } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { type StatusKey, StatusLozenge } from "@/components/ui/lozenge";
import { IssueChip } from "@/components/wiki/editor-nodes";
import type { CommentThreadData } from "@/components/wiki/inline-comment";
import { InlineCommentPopover } from "@/components/wiki/inline-comment";
import { Outline, type OutlineItem } from "@/components/wiki/outline";
import { ReadingColumn } from "@/components/wiki/reading-column";
import type { TreePage } from "../space-tree-client";
import { SpaceTreeClient } from "../space-tree-client";
import { PageActionsClient } from "./page-actions-client";

type RelatedIssue = { key: string; projectKey: string; number: number; title: string; status: StatusKey };
type Attachment = { id: string; name: string; size: string; kind: "image" | "document" | "archive"; uploader: string; uploaderId: string };
type Crumb = { label: string; href?: string };

type PageViewClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  breadcrumb: Crumb[];
  title: string;
  content: string;
  version: number;
  editor: string;
  updated: string;
  archived: boolean;
  canEdit: boolean;
  pages: (TreePage & { title: string })[];
  relatedIssues: RelatedIssue[];
  attachments: Attachment[];
  spaces: { key: string; name: string }[];
  parents: { id: string; title: string }[];
};

const THREAD: CommentThreadData = {
  id: "inline-1",
  author: "Ana Novak",
  body: "Should we include the mobile case here?",
  time: "12m ago",
  quote: "Sessions last 30 days and can be revoked from account security.",
};

const COMMENTS = [
  { id: "pc-1", author: "Ana Novak", authorId: "u2", time: "2h ago", body: "Add a note about the resend cooldown." },
  { id: "pc-2", author: "Kenji Tanaka", authorId: "u3", time: "yesterday", body: "Session lifetime looks right to me." },
];

const OUTLINE: OutlineItem[] = [
  { id: "overview", title: "Overview", level: 1 },
  { id: "issues", title: "Related issues", level: 1 },
  { id: "attachments", title: "Attachments", level: 1 },
  { id: "comments", title: "Comments", level: 1 },
];

const AI_SUGGESTIONS = {
  tldr: "Invitation-only access, six-digit email codes, optional two-factor and 30-day revocable sessions.",
  selection: "“Sessions last 30 days and can be revoked” means users can end a session from account security.",
  actions: "1. Review the session lifetime. 2. Document the resend cooldown. 3. Verify recovery codes.",
};

function AttachmentIcon({ kind }: { kind: Attachment["kind"] }) {
  const Icon = kind === "image" ? ImageIcon : kind === "archive" ? FileArchive : FileText;
  return <Icon className="size-4 text-muted-foreground" />;
}

export function PageViewClient(props: PageViewClientProps) {
  const {
    workspaceSlug,
    workspaceId,
    spaceKey,
    pageId,
    breadcrumb,
    title,
    content,
    version,
    editor,
    updated,
    archived,
    canEdit,
    pages,
    relatedIssues,
    attachments,
    spaces,
    parents,
  } = props;
  const [commentDraft, setCommentDraft] = React.useState("");
  const [aiText, setAiText] = React.useState<string | null>(null);

  const sentences = content.split(". ");
  const firstSentence = sentences.length > 1 ? `${sentences[0]}.` : content;
  const remainder = sentences.slice(1).join(". ");

  return (
    <div className="flex gap-6 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Pages</p>
        <SpaceTreeClient
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pages={pages}
          canEdit={canEdit}
          className="mt-2"
        />
      </aside>

      <div className="min-w-0 flex-1">
        <Breadcrumb className="mb-3">
          <BreadcrumbList>
            {breadcrumb.map((crumb, index) => (
              <React.Fragment key={`${crumb.href ?? "page"}-${crumb.label}`}>
                <BreadcrumbItem>
                  {crumb.href ? (
                    <BreadcrumbLink asChild>
                      <Link href={crumb.href}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
                {index < breadcrumb.length - 1 ? <BreadcrumbSeparator /> : null}
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>

        <PageHeader
          title={title}
          meta={`Edited by ${editor} · ${updated} · v${version}`}
          actions={
            <PageActionsClient
              workspaceSlug={workspaceSlug}
              spaceKey={spaceKey}
              pageId={pageId}
              archived={archived}
              canEdit={canEdit}
              spaces={spaces}
              parents={parents}
            />
          }
        />

        {archived ? (
          <Alert variant="warning" className="mt-4">
            <AlertTitle>This page is archived</AlertTitle>
            <AlertDescription>
              It is hidden from the space tree.{" "}
              <Button size="sm" variant="secondary" onClick={() => toast.success("Page restored")}>
                Restore page
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <SparklesButton label="Page TL;DR" onClick={() => setAiText(AI_SUGGESTIONS.tldr)} />
          <SparklesButton label="Explain selection" onClick={() => setAiText(AI_SUGGESTIONS.selection)} />
          <SparklesButton label="Extract action items" onClick={() => setAiText(AI_SUGGESTIONS.actions)} />
        </div>
        {aiText ? (
          <AiPreviewCard
            text={aiText}
            onAccept={() => toast.success("AI draft added to the page")}
            onDiscard={() => setAiText(null)}
            className="mt-2"
          />
        ) : null}

        <ReadingColumn className="flex flex-col gap-6 px-0">
          <section id="overview" className="flex flex-col gap-3">
            <p className="text-sm leading-6">
              {firstSentence} <InlineCommentPopover thread={THREAD} />
            </p>
            {remainder ? <p className="text-sm leading-6">{remainder}</p> : null}
          </section>

          <section id="issues" className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Related issues</h2>
            {relatedIssues.length ? (
              <ul className="flex flex-col gap-2">
                {relatedIssues.map((issue) => (
                  <li key={issue.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                    <IssueChip issueKey={issue.key} />
                    <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                    <StatusLozenge status={issue.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No issues referenced in this page yet.</p>
            )}
          </section>

          <section id="attachments" className="flex flex-col gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-semibold">
              <Paperclip className="size-4" /> Attachments
            </h2>
            {attachments.length ? (
              <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
                {attachments.map((file) => (
                  <li key={file.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
                    <AttachmentIcon kind={file.kind} />
                    <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
                    <span className="text-xs text-muted-foreground">{file.size}</span>
                    <UserAvatar id={file.uploaderId} name={file.uploader} className="size-5" />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Download ${file.name}`}
                      onClick={() => toast.success(`Downloading ${file.name}`)}
                    >
                      <Download className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No attachments yet."
                action={
                  <Button size="sm" onClick={() => toast.success("Attach a file (prototype)")}>
                    Add attachment
                  </Button>
                }
              />
            )}
          </section>

          <section id="comments" className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">Comments</h2>
            {COMMENTS.map((comment) => (
              <div key={comment.id} className="flex gap-2">
                <UserAvatar id={comment.authorId} name={comment.author} className="size-6" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-xs font-medium">
                    {comment.author} <span className="font-normal text-muted-foreground">{comment.time}</span>
                  </p>
                  <p className="text-sm">{comment.body}</p>
                </div>
              </div>
            ))}
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!commentDraft.trim()) return;
                setCommentDraft("");
                toast.success("Comment added");
              }}
            >
              <Textarea
                aria-label="Write a comment"
                placeholder="Write a comment…"
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
              />
              <div className="flex justify-end">
                <Button type="submit">Comment</Button>
              </div>
            </form>
          </section>
        </ReadingColumn>
      </div>

      <aside className="hidden w-44 shrink-0 xl:block">
        <Outline
          items={OUTLINE}
          onSelect={(id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="sticky top-4"
        />
      </aside>
    </div>
  );
}
