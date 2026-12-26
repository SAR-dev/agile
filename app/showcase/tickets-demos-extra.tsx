"use client";

import { EditorContent } from "@tiptap/react";
import { AtSign, CircleAlert, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, ImageUp, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { type ActivityEvent, ActivityLog } from "@/components/tickets/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/tickets/attachments";
import { AudioBlock } from "@/components/tickets/audio-block";
import { CommentComposer } from "@/components/tickets/comment-composer";
import { type CommentData, CommentItem } from "@/components/tickets/comment-item";
import { Lightbox, toLightboxItem } from "@/components/tickets/lightbox";
import { MentionPopover } from "@/components/tickets/mention-popover";
import { ScreenRecordButton, ScreenRecordingUnsupported } from "@/components/tickets/screen-recorder";
import { SketchBlock } from "@/components/tickets/sketch-block";
import { SketchEditorDialog } from "@/components/tickets/sketch-editor-dialog";
import { VideoBlock } from "@/components/tickets/video-block";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { EventLog } from "@/components/ui/event-log";
import { Lozenge } from "@/components/ui/lozenge";
import { SecretReveal } from "@/components/ui/secret-reveal";
import type { UploadItem } from "@/components/uploads/upload-queue";
import { UploadList } from "@/components/uploads/upload-queue";
import { AnnotateDialog } from "@/components/wiki/editor/annotate-dialog";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import { EditorShell } from "@/components/wiki/editor-shell";
import { CommentEditorDemo, CommentsKitDemo } from "./comments-kit-demo";
import { DEMO_PEOPLE } from "./demo-ticket-data";
import { Section } from "./section";

const rafi = DEMO_PEOPLE[0];
const ana = DEMO_PEOPLE[1];
const kenji = DEMO_PEOPLE[2];

/** Static sample standing in for an uploaded image: `previewUrl` is the grid thumbnail, `downloadUrl` the stored full-size file. */
const SAMPLE_IMAGE_URL = "/showcase/sample-upload.svg";

export const demoAttachments: Attachment[] = [
  {
    id: "a1",
    name: "login-flow.png",
    size: 184320,
    kind: "image",
    uploadedBy: rafi,
    uploadedAt: "3 days ago",
    previewUrl: SAMPLE_IMAGE_URL,
    downloadUrl: SAMPLE_IMAGE_URL,
  },
  { id: "a2", name: "recovery-codes.pdf", size: 57344, kind: "file", uploadedBy: ana, uploadedAt: "yesterday" },
];

/** Fake queue for the upload list: in-flight image, finished image and a failed file. */
const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" fill="#efe7d6"/><circle cx="40" cy="32" r="12" fill="#d9a066"/><path d="M0 80l40-30 30 20 20-14 30 24z" fill="#a9b58a"/></svg>';
function demoUploadItems(): UploadItem[] {
  const image = (name: string) => new File([SAMPLE_SVG], name, { type: "image/svg+xml" });
  return [
    { localId: "demo-uploading", file: image("checkout-error.svg"), status: "uploading", progress: 62 },
    { localId: "demo-done", file: image("onboarding.svg"), status: "done", progress: 100 },
    {
      localId: "demo-error",
      file: new File(["x"], "trace.log", { type: "text/plain" }),
      status: "error",
      progress: 0,
      error: "Upload failed",
    },
  ];
}

const demoComments: CommentData[] = [
  {
    id: "c1",
    author: rafi,
    body: "I can reproduce this on the staged build. The paste handler advances only one box, so the remaining digits are dropped.",
    bodyJson: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "I can reproduce this on the staged build. ", marks: [] },
            { type: "text", text: "The paste handler advances only one box", marks: [{ type: "bold" }] },
            { type: "text", text: ", so the remaining digits are dropped." },
          ],
        },
        { type: "image", attrs: { src: SAMPLE_IMAGE_URL, alt: "paste-bug.png" } },
      ],
    },
    createdAt: "2 hours ago",
    edited: true,
    reactions: [{ emoji: "👍", count: 2, reacted: true }],
    attachments: [{ id: "ca2", name: "console.log", size: 2048, kind: "file", downloadUrl: "/showcase/console.log" }],
    replies: [{ id: "r1", author: ana, body: "Good catch — I'll add a regression test with a six-digit paste.", createdAt: "1 hour ago" }],
  },
  {
    id: "c2",
    author: kenji,
    body: "This is superseded by the new recovery flow.",
    createdAt: "yesterday",
    deleted: true,
  },
];

/** Newest first: a burst of four edits by one person (one grouped entry), then older single entries, then creation. */
const demoEvents: ActivityEvent[] = [
  { id: "e1", actor: rafi, at: "2026-12-20T09:44:00Z", action: "changed Status", detail: "To do → In progress" },
  { id: "e2", actor: rafi, at: "2026-12-20T09:43:00Z", action: "changed Priority", detail: "Medium → High" },
  { id: "e3", actor: rafi, at: "2026-12-20T09:42:00Z", action: "changed Assignee", detail: "none → Ana" },
  { id: "e4", actor: rafi, at: "2026-12-20T09:41:00Z", action: "changed Sprint", detail: "none → Sprint 5" },
  { id: "e5", actor: ana, at: "2026-12-19T15:10:00Z", action: "attached login-flow.png" },
  { id: "e6", actor: kenji, at: "2026-12-19T11:00:00Z", action: "logged 1h 30m" },
  { id: "e7", actor: ana, at: "2026-12-18T16:20:00Z", action: "edited the description" },
  ...Array.from({ length: 10 }, (_, index): ActivityEvent => {
    const actor = [rafi, ana, kenji][index % 3];
    const day = String(17 - Math.floor(index / 2)).padStart(2, "0");
    const hour = index % 2 === 0 ? "14" : "10";
    return {
      id: `older-${index}`,
      actor,
      at: `2026-12-${day}T${hour}:00:00Z`,
      action: "changed Estimate",
      detail: `${index + 1} → ${index + 2}`,
    };
  }),
  { id: "e0", actor: rafi, at: "2026-12-07T08:30:00Z", action: "created this ticket", standalone: true },
];

type PrBadgeState = "open" | "merged" | "checks-failed" | "closed" | "draft";

/** PR/MR status badge: open, merged, checks failed (plus closed/draft) with icon + label, never color-only. */
function PullRequestStatusBadge({ state }: { state: PrBadgeState }) {
  const t = useTranslations("showcase.ticketsExtra");
  const meta: Record<PrBadgeState, { label: string; tone: "progress" | "done" | "danger" | "neutral"; Icon: LucideIcon }> = {
    open: { label: t("prOpen"), tone: "progress", Icon: GitPullRequest },
    merged: { label: t("prMerged"), tone: "done", Icon: GitMerge },
    "checks-failed": { label: t("prChecksFailed"), tone: "danger", Icon: CircleAlert },
    closed: { label: t("prClosed"), tone: "neutral", Icon: GitPullRequest },
    draft: { label: t("prDraft"), tone: "neutral", Icon: GitPullRequest },
  };
  const { label, tone, Icon } = meta[state];
  return (
    <Lozenge tone={tone} className="shrink-0 gap-1">
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </Lozenge>
  );
}

type DevEntry = {
  id: string;
  kind: "branch" | "pr" | "mr" | "commit";
  label: string;
  time: string;
  prState?: PrBadgeState;
};

/** Branch / PR / MR / commit timeline extending the dev-link panel rows with a time rail. */
function DevActivityTimeline({ entries }: { entries: DevEntry[] }) {
  const t = useTranslations("showcase.ticketsExtra");
  const kindLabel: Record<DevEntry["kind"], string> = {
    branch: t("devBranch"),
    pr: t("devPr"),
    mr: t("devMr"),
    commit: t("devCommit"),
  };
  const KindIcon: Record<DevEntry["kind"], LucideIcon> = {
    branch: GitBranch,
    pr: GitPullRequest,
    mr: GitPullRequest,
    commit: GitCommitHorizontal,
  };
  return (
    <ol className="flex flex-col" data-slot="dev-activity-timeline">
      {entries.map((entry) => {
        const Icon = KindIcon[entry.kind];
        return (
          <li key={entry.id} className="flex gap-2.5 py-1.5">
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary">
              <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{kindLabel[entry.kind]}</span> <span className="text-muted-foreground">{entry.label}</span>
                </span>
                {entry.prState ? <PullRequestStatusBadge state={entry.prState} /> : null}
              </span>
            </span>
            <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{entry.time}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Inbound git integration settings: webhook URL, show-once secret reveal, and the delivery log. */
function GitIntegrationSettings() {
  const t = useTranslations("showcase.ticketsExtra");
  const ts = useTranslations("sharedUi");
  const webhookUrl = "https://agile.example.com/api/integrations/github";
  return (
    <div className="flex flex-col gap-3" data-slot="git-integration-settings">
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("gitWebhookUrl")}</p>
        <div className="mt-1.5 flex min-w-0 items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-muted px-2.5 py-2 font-mono text-xs">
            {webhookUrl}
          </code>
          <CopyButton value={webhookUrl} iconOnly />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{t("gitWebhookHint")}</p>
      </div>
      <SecretReveal value="whsec_demo_git_secret" onRotate={() => toast.success(t("gitRotated"))} />
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("gitDeliveryLog")}</p>
        <EventLog
          className="mt-1.5"
          items={[
            { id: "d1", title: ts("samples.eventCreated"), time: "12m", statusLabel: ts("samples.delivered"), tone: "success" },
            {
              id: "d2",
              title: ts("samples.eventFailed"),
              time: "1h",
              statusLabel: ts("samples.failed"),
              tone: "error",
              detail: ts("samples.eventDetail"),
              canRetry: true,
            },
          ]}
          onRetry={() => toast.success(ts("samples.retrying"))}
        />
      </div>
    </div>
  );
}

/** Long enough to show the code block's horizontal scroll on a narrow screen. */
const CODE_SAMPLE = `export function can(actor: Actor, action: Action, resource: Resource): boolean {
  if (actor.isAdmin) return true;
  return resource.workspaceId === actor.workspaceId && roleAllows(actor.role, action) && resource.projectId === actor.projectId;
}`;

const MERMAID_SAMPLE = `flowchart TD
  A[Sign in] --> B{Code valid?}
  B -- yes --> C[Session]
  B -- no --> A`;

const MERMAID_BROKEN = `flowchart TD
  A[Unclosed --> B`;

const CODE_DEMO_HTML = `<pre><code class="language-typescript">${CODE_SAMPLE}</code></pre>`;

const MERMAID_DEMO_HTML = `<pre><code class="language-mermaid">${MERMAID_SAMPLE}</code></pre>
<p>The syntax-error state, instead of a diagram:</p>
<pre><code class="language-mermaid">${MERMAID_BROKEN}</code></pre>`;

const DEMO_ANNOTATION_ATTACHMENT_ID = "00000000-0000-0000-0000-000000000000";

/** Raster copy of the sample: annotation decodes with createImageBitmap, which rejects SVG blobs. */
const ANNOTATE_IMAGE_URL = "/showcase/sample-upload.png";

/**
 * The real AnnotateDialog works from an editor instance. The dialog annotates
 * the sample through a URL with a query suffix, so its save finds no matching
 * image node and leaves this demo's document untouched; the exported result is
 * previewed below instead of being stored.
 */
function ImageAnnotatorDemo() {
  const t = useTranslations("showcase.ticketsExtra");
  const [open, setOpen] = React.useState(false);
  const [result, setResult] = React.useState<string | null>(null);
  const resultRef = React.useRef<string | null>(null);
  const upload = async (file: File) => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    const url = URL.createObjectURL(file);
    resultRef.current = url;
    setResult(url);
    return `/api/attachments/${DEMO_ANNOTATION_ATTACHMENT_ID}/download`;
  };
  const editor = useWikiEditor({ content: `<p><img src="${ANNOTATE_IMAGE_URL}" alt="${t("annotateSampleAlt")}"></p>` });
  // The result preview is a local object URL: release it when the demo unmounts.
  React.useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    },
    [],
  );
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <div className="rounded-lg border border-border bg-card">
        {editor ? <EditorContent editor={editor} className="wiki-prose px-4 py-3" /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={!editor} onClick={() => setOpen(true)}>
          <ImageUp className="size-4" /> {t("annotateOpen")}
        </Button>
        <span className="text-sm text-muted-foreground">{t("annotateHint")}</span>
      </div>
      {result ? (
        <figure className="w-full max-w-sm overflow-hidden rounded-lg border border-border bg-card" data-demo-result="annotated-image">
          {/* biome-ignore lint/performance/noImgElement: locally generated preview of the exported canvas */}
          <img src={result} alt={t("annotateResultAlt")} className="w-full" />
          <figcaption className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">{t("annotateResult")}</figcaption>
        </figure>
      ) : null}
      {open && editor ? (
        <AnnotateDialog editor={editor} src={`${ANNOTATE_IMAGE_URL}?annotate`} onUpload={upload} onClose={() => setOpen(false)} />
      ) : null}
    </div>
  );
}

const DEMO_VIDEO_URL = "/showcase/sample-video.webm";

/** Video block states: a working file, a format the browser cannot play, and a file that fails to load. */
function VideoStatesDemo() {
  const t = useTranslations("showcase.ticketsExtra");
  const cases = [
    { key: "ok", caption: t("richVideoCaption"), src: DEMO_VIDEO_URL, mimeType: "video/webm" },
    { key: "unsupported", caption: t("richVideoUnsupportedCaption"), src: "/showcase/sample-video.avi", mimeType: "video/x-msvideo" },
    { key: "failed", caption: t("richVideoFailedCaption"), src: "/showcase/missing-video.mp4", mimeType: "video/mp4" },
  ];
  return (
    <>
      {cases.map((item) => (
        <div key={item.key} className="flex flex-col gap-2" data-demo-video={item.key}>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{item.caption}</p>
          <VideoBlock src={item.src} downloadUrl={item.src} mimeType={item.mimeType} className="max-w-md" />
        </div>
      ))}
    </>
  );
}

const DEMO_AUDIO_URL = "/showcase/sample-audio.wav";

/** Audio block states: a playable file, a format the browser cannot play, and a file that fails to load. */
function AudioStatesDemo() {
  const t = useTranslations("showcase.ticketsExtra");
  const cases = [
    { key: "ok", caption: t("richAudioCaption"), src: DEMO_AUDIO_URL, mimeType: "audio/wav" },
    { key: "unsupported", caption: t("richAudioUnsupportedCaption"), src: "/showcase/sample-audio.wma", mimeType: "audio/x-ms-wma" },
    { key: "failed", caption: t("richAudioFailedCaption"), src: "/showcase/missing-audio.mp3", mimeType: "audio/mpeg" },
  ];
  return (
    <>
      {cases.map((item) => (
        <div key={item.key} className="flex flex-col gap-2" data-demo-audio={item.key}>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{item.caption}</p>
          <AudioBlock src={item.src} downloadUrl={item.src} mimeType={item.mimeType} className="max-w-md" />
        </div>
      ))}
    </>
  );
}

/** Screen recording states: the record control on a desktop browser, and the notice shown where capture is unavailable. */
function ScreenRecordStatesDemo() {
  const t = useTranslations("showcase.ticketsExtra");
  return (
    <>
      <div className="flex flex-col gap-2" data-demo-screen="record">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richScreenRecordCaption")}</p>
        <div className="flex items-center gap-2">
          <ScreenRecordButton failedMessage={t("richScreenRecordCaption")} onAttach={() => undefined} />
        </div>
      </div>
      <div className="flex flex-col gap-2" data-demo-screen="unsupported">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richScreenRecordUnsupportedCaption")}</p>
        <ScreenRecordingUnsupported />
      </div>
    </>
  );
}

const DEMO_SKETCH_URL = "/showcase/sample-sketch.svg";

/** Sketch block states: a saved drawing, the not-yet-saved placeholder, and an image that fails to load. */
function SketchStatesDemo() {
  const t = useTranslations("showcase.ticketsExtra");
  const [editing, setEditing] = React.useState(false);
  const cases = [
    { key: "saved", caption: t("richSketchCaption"), src: DEMO_SKETCH_URL },
    { key: "placeholder", caption: t("richSketchPlaceholderCaption"), src: null },
    { key: "failed", caption: t("richSketchFailedCaption"), src: "/showcase/missing-sketch.svg" },
  ];
  return (
    <>
      {cases.map((item) => (
        <div key={item.key} className="flex flex-col gap-2" data-demo-sketch={item.key}>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{item.caption}</p>
          <SketchBlock
            src={item.src}
            caption={t("sketchDemoCaption")}
            onEdit={item.key === "saved" ? () => setEditing(true) : undefined}
            className="max-w-md"
          />
        </div>
      ))}
      {editing ? (
        <SketchEditorDialog open={editing} onOpenChange={setEditing} caption={t("sketchDemoCaption")} onSave={async () => undefined} />
      ) : null}
    </>
  );
}

/** One section with a title, text, code and an image, to show what a collapsible holds. */
function collapsibleDemoHtml(title: string, body: string, imageAlt: string): string {
  return `<details class="wiki-collapsible" data-collapsible><summary>${title}</summary><div class="wiki-collapsible-body"><p>${body}</p><pre><code class="language-typescript">${CODE_SAMPLE}</code></pre><p><img src="${ANNOTATE_IMAGE_URL}" alt="${imageAlt}"></p></div></details>`;
}

/** Remaining ticket demos: discussion, history and attachments. */
export function TicketsShowcaseExtra() {
  const t = useTranslations("showcase.ticketsExtra");
  const tsSamples = useTranslations("sharedUi");
  const [picked, setPicked] = React.useState<Attachment[]>([]);
  const [uploadItems, setUploadItems] = React.useState<UploadItem[]>(demoUploadItems);
  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);
  const pickedRef = React.useRef(picked);
  pickedRef.current = picked;
  // Local object URLs are only valid for this page view; release them on leave.
  React.useEffect(
    () => () => {
      for (const item of pickedRef.current) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    },
    [],
  );

  const addFiles = (files: File[]) => {
    toast.success(t("filesQueued", { count: files.length }));
    const images = files
      .filter((file) => file.type.startsWith("image/"))
      .map<Attachment>((file) => {
        const url = URL.createObjectURL(file);
        return {
          id: `picked-${crypto.randomUUID()}`,
          name: file.name,
          size: file.size,
          kind: "image",
          uploadedBy: rafi,
          uploadedAt: t("justNow"),
          previewUrl: url,
          downloadUrl: url,
        };
      });
    if (images.length) setPicked((current) => [...current, ...images]);
  };
  const imageAttachments = [...demoAttachments, ...picked].filter((item) => item.kind === "image");
  const lightboxItems = imageAttachments.map(toLightboxItem);

  return (
    <>
      <Section title={t("sectionComments")} group="tickets">
        <div className="max-w-2xl">
          <CommentComposer
            onSubmit={(body) => toast.success(t("commentAdded"), { description: body.slice(0, 60) })}
            onAttach={(files) => toast.success(t("filesAttached", { count: files.length }))}
          />
          <div className="mt-3 flex flex-col">
            {demoComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onReply={(body) => toast.success(t("replyAdded"), { description: body.slice(0, 60) })}
                onEdit={() => toast.success(t("editComment"))}
                onDelete={() => toast.success(t("commentDeleted"))}
                onReact={(emoji) => toast.success(t("reacted", { emoji }))}
              />
            ))}
          </div>
          <MentionPopover onSelect={(user) => toast.success(t("mentioned", { name: user.name }))}>
            <Button type="button" variant="secondary" size="sm">
              <AtSign className="size-4" /> {t("mention")}
            </Button>
          </MentionPopover>
        </div>
      </Section>
      <Section title={t("commentKit")} group="tickets">
        <CommentsKitDemo />
      </Section>
      <Section title={t("commentEditor")} group="tickets">
        <CommentEditorDemo />
      </Section>
      <Section title={t("sectionActivity")} group="tickets">
        <div className="max-w-2xl">
          <ActivityLog events={demoEvents} />
        </div>
      </Section>
      <Section title={t("sectionAttachments")} group="tickets">
        <div className="flex max-w-2xl flex-col gap-3">
          <AttachmentDropzone onFiles={addFiles} />
          <p className="text-xs text-muted-foreground">{t("pickHint")}</p>
          <UploadList
            items={uploadItems}
            onCancel={(id) => setUploadItems((items) => items.filter((item) => item.localId !== id))}
            onRemove={(id) => setUploadItems((items) => items.filter((item) => item.localId !== id))}
            onRetry={(id) =>
              setUploadItems((items) =>
                items.map((item) => (item.localId === id ? { ...item, status: "uploading", progress: 30, error: undefined } : item)),
              )
            }
          />
          <AttachmentGrid
            attachments={imageAttachments}
            onOpen={(item) =>
              setLightboxIndex(
                Math.max(
                  imageAttachments.findIndex((image) => image.id === item.id),
                  0,
                ),
              )
            }
          />
          <div className="rounded-lg border border-border bg-card px-2">
            {demoAttachments.map((item) => (
              <AttachmentRow
                key={item.id}
                attachment={item}
                onOpen={() => toast.success(t("open", { name: item.name }))}
                onDownload={() => toast.success(t("download", { name: item.name }))}
                onDelete={() => toast.success(t("delete", { name: item.name }))}
              />
            ))}
          </div>
          <Lightbox
            items={lightboxItems}
            index={lightboxIndex ?? 0}
            onIndexChange={setLightboxIndex}
            open={lightboxIndex !== null}
            onOpenChange={(open) => !open && setLightboxIndex(null)}
          />
          <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setLightboxIndex(0)}>
            {t("openPreview")}
          </Button>
        </div>
      </Section>
      <Section title={t("sectionDevActivity")} nav={t("sectionDevActivityNav")} group="tickets">
        <div className="grid max-w-2xl gap-4 [&>*]:min-w-0">
          <div className="rounded-lg border border-border bg-card px-3 py-1">
            <DevActivityTimeline
              entries={[
                { id: "v1", kind: "branch", label: tsSamples("samples.branchName"), time: "2h" },
                { id: "v2", kind: "pr", label: t("devPrTitle"), time: "1h", prState: "checks-failed" },
                { id: "v3", kind: "mr", label: t("devMrTitle"), time: "1d", prState: "merged" },
                { id: "v4", kind: "commit", label: t("devCommitMsg"), time: "1d" },
                { id: "v5", kind: "pr", label: t("devPrTitle"), time: "2d", prState: "open" },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PullRequestStatusBadge state="open" />
            <PullRequestStatusBadge state="merged" />
            <PullRequestStatusBadge state="checks-failed" />
            <PullRequestStatusBadge state="closed" />
            <PullRequestStatusBadge state="draft" />
          </div>
          <GitIntegrationSettings />
        </div>
      </Section>
      <Section title={t("sectionRichEditor")} nav={t("sectionRichEditorNav")} group="tickets">
        <div className="flex max-w-2xl flex-col gap-5">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richCodeCaption")}</p>
            <EditorShell content={CODE_DEMO_HTML} onChange={() => undefined} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richMermaidCaption")}</p>
            <EditorShell content={MERMAID_DEMO_HTML} onChange={() => undefined} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richAnnotateCaption")}</p>
            <ImageAnnotatorDemo />
          </div>
          <VideoStatesDemo />
          <AudioStatesDemo />
          <ScreenRecordStatesDemo />
          <SketchStatesDemo />
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("richCollapsibleCaption")}</p>
            <EditorShell
              content={collapsibleDemoHtml(t("collapsibleDemoTitle"), t("collapsibleDemoBody"), t("collapsibleDemoImageAlt"))}
              onChange={() => undefined}
            />
            <EditorShell
              editable={false}
              content={collapsibleDemoHtml(t("collapsibleDemoTitle"), t("collapsibleDemoBody"), t("collapsibleDemoImageAlt"))}
            />
          </div>
        </div>
      </Section>
    </>
  );
}
