"use client";

import { AtSign } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { type ActivityEvent, ActivityLog, ActivityLogItem } from "@/components/issues/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { CommentComposer } from "@/components/issues/comment-composer";
import { type CommentData, CommentItem } from "@/components/issues/comment-item";
import { Lightbox, toLightboxItem } from "@/components/issues/lightbox";
import { MentionPopover } from "@/components/issues/mention-popover";
import { Button } from "@/components/ui/button";
import type { UploadItem } from "@/components/uploads/upload-queue";
import { UploadList } from "@/components/uploads/upload-queue";
import { DEMO_PEOPLE } from "./demo-issue-data";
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

const demoEvents: ActivityEvent[] = [
  { id: "e1", actor: rafi, action: "created this issue", at: "3 days ago", kind: "created" },
  { id: "e2", actor: ana, action: "changed status to", detail: "In progress", at: "yesterday", kind: "status" },
  { id: "e3", actor: kenji, action: "attached", detail: "login-flow.png", at: "2 hours ago", kind: "attachment" },
];

/** Remaining issue demos: discussion, history and attachments. */
export function IssuesShowcaseExtra() {
  const t = useTranslations("showcase.issuesExtra");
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
      <Section title={t("sectionComments")}>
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
      <Section title={t("sectionActivity")}>
        <div className="max-w-2xl">
          <ActivityLogItem event={demoEvents[0]} />
          <ActivityLog events={demoEvents} />
        </div>
      </Section>
      <Section title={t("sectionAttachments")}>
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
    </>
  );
}
