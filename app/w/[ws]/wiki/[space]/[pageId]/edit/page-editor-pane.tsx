"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { toast } from "sonner";
import { fetchLinkEmbedAction } from "@/app/actions/wiki-pages";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { PageBreadcrumb, type PageCrumb } from "@/components/wiki/page-breadcrumb";
import { uploadFile } from "@/lib/attachments/upload-client";
import type { EditorJson } from "@/lib/tickets/description";
import type { EditorRef } from "./editor-ref";

type PageEditorPaneProps = {
  pageId: string;
  /** Space and ancestors, as above the title in the published view. */
  breadcrumb: PageCrumb[];
  initialContentJson: Record<string, unknown> | null;
  /** True while the draft has unsaved changes, so the editor stops following the stored copy. */
  contentSyncPaused?: boolean;
  editorRef: EditorRef;
  editable: boolean;
  onChange: () => void;
  onImageRedacted: (attachmentId: string) => void;
  onTitleChange: (value: string) => void;
  onPickTicket: React.ComponentProps<typeof PageEditor>["onPickTicket"];
  onSearchTickets: React.ComponentProps<typeof PageEditor>["onSearchTickets"];
  onSearchMembers: React.ComponentProps<typeof PageEditor>["onSearchMembers"];
  onPickPage?: React.ComponentProps<typeof PageEditor>["onPickPage"];
  onSearchPages?: React.ComponentProps<typeof PageEditor>["onSearchPages"];
  onResolvePages?: React.ComponentProps<typeof PageEditor>["onResolvePages"];
  initialPageLinks?: React.ComponentProps<typeof PageEditor>["initialPageLinks"];
  onAiAssist?: React.ComponentProps<typeof PageEditor>["onAiAssist"];
  aiLabel?: React.ComponentProps<typeof PageEditor>["aiLabel"];
  title: string;
  titleAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  growTitle: (el: HTMLTextAreaElement | null) => void;
  titleLabel: string;
  titlePlaceholder: string;
  toolbarRight: React.ReactNode;
  children: React.ReactNode;
};

/** The TipTap editor plus its breadcrumb, title field and toolbar. The page tree is in the shell sidebar. */
export function PageEditorPane({
  pageId,
  breadcrumb,
  initialContentJson,
  contentSyncPaused,
  editorRef,
  editable,
  onChange,
  onImageRedacted,
  onTitleChange,
  onPickTicket,
  onSearchTickets,
  onSearchMembers,
  onPickPage,
  onSearchPages,
  onResolvePages,
  initialPageLinks,
  onAiAssist,
  aiLabel,
  title,
  titleAreaRef,
  growTitle,
  titleLabel,
  titlePlaceholder,
  toolbarRight,
  children,
}: PageEditorPaneProps) {
  const te = useTranslations("editor");
  return (
    <PageEditor
      content={(initialContentJson ?? undefined) as EditorJson | undefined}
      pauseContentSync={contentSyncPaused}
      onChange={onChange}
      onImageRedacted={onImageRedacted}
      onReady={(current: Editor) => {
        editorRef.current = current;
      }}
      onUploadImage={async (file) => {
        try {
          const view = await uploadFile({ pageId }, file);
          return view.downloadUrl;
        } catch {
          toast.error(te("imageUploadFailed"));
          return null;
        }
      }}
      onPickTicket={onPickTicket}
      onSearchTickets={onSearchTickets}
      onSearchMembers={onSearchMembers}
      onPickPage={onPickPage}
      onSearchPages={onSearchPages}
      onResolvePages={onResolvePages}
      initialPageLinks={initialPageLinks}
      onFetchLinkEmbed={async (url) => {
        const result = await fetchLinkEmbedAction({ url });
        if (!result.ok) {
          toast.error(result.error?.message ?? te("linkEmbedFailed"));
          return null;
        }
        return result.data;
      }}
      editable={editable}
      onAiAssist={onAiAssist}
      aiLabel={aiLabel}
      toolbarRight={toolbarRight}
    >
      <PageBreadcrumb items={breadcrumb} />
      {children}
      <TitleField
        title={title}
        label={titleLabel}
        placeholder={titlePlaceholder}
        onChange={onTitleChange}
        titleAreaRef={titleAreaRef}
        growTitle={growTitle}
        editorRef={editorRef}
      />
    </PageEditor>
  );
}

type TitleFieldProps = {
  title: string;
  label: string;
  placeholder: string;
  onChange: (value: string) => void;
  titleAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  growTitle: (el: HTMLTextAreaElement | null) => void;
  editorRef: EditorRef;
};

/** The borderless, auto-growing page title; Enter jumps into the editor body. */
function TitleField({ title, label, placeholder, onChange, titleAreaRef, growTitle, editorRef }: TitleFieldProps) {
  return (
    <>
      <h1 className="sr-only">{title || placeholder}</h1>
      <textarea
        ref={titleAreaRef}
        id="page-title"
        aria-label={label}
        placeholder={placeholder}
        value={title}
        rows={1}
        onChange={(event) => {
          onChange(event.target.value);
          growTitle(event.currentTarget);
        }}
        onKeyDown={(event) => {
          // Enter also confirms an IME conversion (Japanese input); leave that one alone.
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            editorRef.current?.chain().focus().run();
          }
        }}
        className="w-full resize-none bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground/60 focus-visible:outline-none"
      />
    </>
  );
}
