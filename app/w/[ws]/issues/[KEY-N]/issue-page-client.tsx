"use client";

import { Copy, Link2, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AiStrip } from "@/components/ai/ai-strip";
import { type ActivityEvent, ActivityLog } from "@/components/issues/activity-log";
import { AttachmentDropzone } from "@/components/issues/attachments";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { CommentComposer } from "@/components/issues/comment-composer";
import { type CommentData, CommentItem } from "@/components/issues/comment-item";
import { InlineTitle } from "@/components/issues/inline-title";
import { LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import { WatchButton } from "@/components/issues/watch-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatDateTime } from "@/lib/mock/api";
import type { Issue, Person, Sprint } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";
import { IssueFieldsClient } from "./issue-fields-client";

type Props = {
  ws: string;
  issue: Issue;
  people: Person[];
  sprints: Sprint[];
  labels: { id: string; name: string }[];
  related: Issue[];
  currentUser: Person;
};

function toComments(issue: Issue): CommentData[] {
  return issue.comments.map((comment) => ({
    id: comment.id,
    author: { id: comment.author.id, name: comment.author.name },
    body: comment.body,
    createdAt: formatDateTime(comment.createdAt),
    edited: comment.edited,
    deleted: comment.deleted,
    replies: comment.replies.map((reply) => ({
      id: reply.id,
      author: { id: reply.author.id, name: reply.author.name },
      body: reply.body,
      createdAt: formatDateTime(reply.createdAt),
    })),
  }));
}

/** Full issue view: header, discussion tabs, related sections and the editable field column. */
export function IssuePageContent({ ws, issue, people, sprints, labels, related, currentUser }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState<Issue>(issue);
  const [watching, setWatching] = useState(false);
  const [comments, setComments] = useState<CommentData[]>(() => toComments(issue));
  const key = formatIssueKey(current.projectKey, current.number);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };
  const openIssue = (item: { projectKey: string; number: number }) =>
    router.push(`/w/${ws}/issues/${formatIssueKey(item.projectKey, item.number)}`);

  const children: ChildIssue[] = (current.childTotal > 0 ? related.filter((item) => item.epic === current.epic) : [])
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      projectKey: item.projectKey,
      number: item.number,
      title: item.title,
      status: item.status,
      type: item.type,
      points: item.points,
      assignee: item.assignee,
    }));
  const linkGroups: LinkGroup[] = [
    {
      relation: "relates to",
      issues: related.slice(0, 2).map((item) => ({
        id: item.id,
        projectKey: item.projectKey,
        number: item.number,
        title: item.title,
        status: item.status,
      })),
    },
  ];
  const events: ActivityEvent[] = [
    {
      id: "created",
      actor: { id: current.reporter.id, name: current.reporter.name },
      action: "created this issue",
      at: formatDate(current.createdAt),
      kind: "created",
    },
    {
      id: "status",
      actor: { id: current.reporter.id, name: current.reporter.name },
      action: "changed status to",
      detail: current.status.replace("_", " "),
      at: formatDate(current.updatedAt),
      kind: "status",
    },
    ...comments.map((comment) => ({
      id: `comment-${comment.id}`,
      actor: { id: comment.author.id, name: comment.author.name },
      action: "commented",
      at: comment.createdAt,
      kind: "comment" as const,
    })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <TypeDot type={current.type} />
        <IssueKey projectKey={current.projectKey} number={current.number} />
        <BlockedBadge count={current.blocked ? 1 : 0} />
        <InlineTitle
          value={current.title}
          onSave={(title) => {
            setCurrent((prev) => ({ ...prev, title }));
            toast.success("Title updated");
          }}
          className="min-w-56 flex-1"
        />
        <WatchButton watching={watching} count={people.length} onToggle={setWatching} />
        <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue link" onClick={copyLink}>
          <Link2 className="size-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Copy issue key"
          onClick={() => {
            void navigator.clipboard?.writeText(key);
            toast.success("Issue key copied");
          }}
        >
          <Copy className="size-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="More issue actions">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => toast.success("Issue deleted (prototype)")} className="text-destructive">
              Delete issue
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toast.success("Type conversion requested")}>Convert type</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toast.success("Move to sprint requested")}>Move to sprint</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-5">
          <AiStrip />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Description</h2>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{current.description || "No description yet."}</p>
          </section>
          <ChildIssues issues={children} onAdd={() => toast.success("Add child issue requested")} onOpen={openIssue} />
          <LinkedIssues groups={linkGroups} onAdd={() => toast.success("Link issue dialog requested")} onOpen={openIssue} />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Attachments</h2>
            <AttachmentDropzone onFiles={(files) => toast.success(`${files.length} file(s) attached`)} />
            <p className="text-xs text-muted-foreground">No attachments yet.</p>
          </section>
          <Tabs defaultValue="comments">
            <TabsList>
              <TabsTrigger value="comments">Comments</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
            </TabsList>
            <TabsContent value="comments" className="flex flex-col gap-2 pt-3">
              <CommentComposer
                users={people}
                onSubmit={(body) => {
                  setComments((prev) => [
                    ...prev,
                    {
                      id: `local-${prev.length}`,
                      author: { id: currentUser.id, name: currentUser.name },
                      body,
                      createdAt: "Just now",
                      replies: [],
                    },
                  ]);
                  toast.success("Comment added");
                }}
              />
              {comments.map((comment) => (
                <CommentItem key={comment.id} comment={comment} onReply={() => toast.success("Reply added")} />
              ))}
            </TabsContent>
            <TabsContent value="activity" className="pt-3">
              <ActivityLog events={events} />
            </TabsContent>
            <TabsContent value="history" className="pt-3">
              <ul className="divide-y divide-border rounded-lg border border-border">
                <li className="flex h-8 items-center gap-2 px-2 text-sm">
                  <span className="font-medium">Created</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(current.createdAt)}</span>
                </li>
                <li className="flex h-8 items-center gap-2 px-2 text-sm">
                  <span className="font-medium">Last updated</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(current.updatedAt)}</span>
                </li>
              </ul>
            </TabsContent>
          </Tabs>
        </div>
        <IssueFieldsClient issue={current} people={people} sprints={sprints} labels={labels} related={related} />
      </div>
    </div>
  );
}
