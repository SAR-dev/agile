"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { toast } from "sonner";
import { fetchLinkEmbedAction } from "@/app/actions/wiki-pages";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import type { TreePage } from "@/components/wiki/space-tree-client";
import { SpaceTreeClient } from "@/components/wiki/space-tree-client";
import { uploadFile } from "@/lib/attachments/upload-client";
import type { EditorJson } from "@/lib/issues/description";
import type { EditorRef } from "./editor-ref";

type PageEditorPaneProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  pages: TreePage[];
  initialContentJson: Record<string, unknown> | null;
  editorRef: EditorRef;
  editable: boolean;
  onChange: () => void;
  onTitleChange: (value: string) => void;
  onPickIssue: React.ComponentProps<typeof PageEditor>["onPickIssue"];
  onSearchIssues: React.ComponentProps<typeof PageEditor>["onSearchIssues"];
  onSearchMembers: React.ComponentProps<typeof PageEditor>["onSearchMembers"];
  onAiAssist?: React.ComponentProps<typeof PageEditor>["onAiAssist"];
  aiLabel?: React.ComponentProps<typeof PageEditor>["aiLabel"];
  title: string;
  titleAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  growTitle: (el: HTMLTextAreaElement | null) => void;
  titleLabel: string;
  titlePlaceholder: string;
  /** Heading above the page tree in the sidebar. */
  sidebarLabel: string;
  toolbarRight: React.ReactNode;
  children: React.ReactNode;
};

/** The TipTap editor plus its title field, page-tree sidebar and toolbar. */
export function PageEditorPane({
  workspaceSlug,
  workspaceId,
  spaceKey,
  pageId,
  pages,
  initialContentJson,
  editorRef,
  editable,
  onChange,
  onTitleChange,
  onPickIssue,
  onSearchIssues,
  onSearchMembers,
  onAiAssist,
  aiLabel,
  title,
  titleAreaRef,
  growTitle,
  titleLabel,
  titlePlaceholder,
  sidebarLabel,
  toolbarRight,
  children,
}: PageEditorPaneProps) {
  const te = useTranslations("editor");
  return (
    <PageEditor
      content={(initialContentJson ?? undefined) as EditorJson | undefined}
      onChange={onChange}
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
      onPickIssue={onPickIssue}
      onSearchIssues={onSearchIssues}
      onSearchMembers={onSearchMembers}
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
      sidebar={
        <>
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{sidebarLabel}</p>
          <SpaceTreeClient
            workspaceSlug={workspaceSlug}
            workspaceId={workspaceId}
            spaceKey={spaceKey}
            pages={pages}
            canEdit
            className="mt-2"
          />
        </>
      }
      toolbarRight={toolbarRight}
    >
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
          if (event.key === "Enter") {
            event.preventDefault();
            editorRef.current?.chain().focus().run();
          }
        }}
        className="w-full resize-none rounded-md bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring/40"
      />
    </>
  );
}
