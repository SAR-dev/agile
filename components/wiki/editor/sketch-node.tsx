"use client";

import type { Editor } from "@tiptap/react";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { SketchBlock } from "@/components/tickets/sketch-block";
import { SketchEditorDialog } from "@/components/tickets/sketch-editor-dialog";
import { attachmentDownloadUrl } from "@/lib/attachments/urls";
import { isSvgText, MAX_SKETCH_SVG_CHARS } from "@/lib/editor/sketch";
import { diagramStorage } from "./diagram-node";
import { type SketchAttrs, SketchNodeBase } from "./sketch-node-base";

export type { SketchAttrs };

/**
 * Insert a placeholder sketch node; its node view opens the editor on mount.
 * On cancel the node view deletes the node, so a placeholder never persists.
 */
export function insertSketchBlock(editor: Editor): void {
  editor
    .chain()
    .focus()
    .insertContent({ type: "sketch", attrs: { attachmentId: "", caption: "" } })
    .run();
}

function SketchView({ editor, node, updateAttributes, deleteNode, getPos }: NodeViewProps) {
  const t = useTranslations("editor");
  const attrs = node.attrs as SketchAttrs;
  const attachmentId = typeof attrs.attachmentId === "string" ? attrs.attachmentId : "";
  const caption = typeof attrs.caption === "string" ? attrs.caption : "";
  const editable = useEditorState({ editor, selector: ({ editor: current }) => current.isEditable });
  const [open, setOpen] = React.useState(false);
  const [initialSvg, setInitialSvg] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const openRequestedRef = React.useRef(false);

  const openEditor = React.useCallback(async () => {
    if (openRequestedRef.current) return;
    openRequestedRef.current = true;
    if (!attachmentId) {
      setInitialSvg(null);
      setOpen(true);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(attachmentDownloadUrl(attachmentId), { headers: { accept: "image/svg+xml, */*" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_SKETCH_SVG_CHARS || !isSvgText(text)) throw new Error("not a sketch");
      setInitialSvg(text);
      setOpen(true);
    } catch {
      toast.error(t("sketchLoadFailed"));
      openRequestedRef.current = false;
    } finally {
      setLoading(false);
    }
  }, [attachmentId, t]);

  // A freshly inserted placeholder (empty attachmentId, a state the shared
  // validator rejects for persistence, so it can only be transient) opens the
  // editor right away. Double-click / Edit use openEditor below.
  React.useEffect(() => {
    if (!attachmentId && editable) void openEditor();
  }, [attachmentId, editable, openEditor]);

  if (!editable && !attachmentId) return null;

  const handleSave = async (file: File) => {
    const upload = diagramStorage(editor).uploadDiagramFile;
    if (!upload) throw new Error("no upload available on this surface");
    const newId = await upload(file);
    if (!newId) throw new Error("sketch upload failed");
    updateAttributes({ attachmentId: newId });
  };

  const handleCancel = () => {
    openRequestedRef.current = false;
    // Placeholder nodes exist only until their first save: cancel removes them.
    if (!attachmentId) deleteNode();
  };

  const pos = typeof getPos === "function" ? getPos() : undefined;

  return (
    <NodeViewWrapper data-sketch-node={pos ?? undefined} className="my-2">
      <SketchBlock
        src={attachmentId ? attachmentDownloadUrl(attachmentId) : null}
        caption={caption}
        placeholderLabel={t("sketchPlaceholder")}
        onEdit={editable ? () => void openEditor() : undefined}
        onDoubleClick={editable ? () => void openEditor() : undefined}
      />
      {open ? (
        <SketchEditorDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) openRequestedRef.current = false;
          }}
          initialSvg={initialSvg}
          caption={caption}
          onSave={handleSave}
          onCancel={handleCancel}
        />
      ) : null}
      {loading ? <span className="sr-only">{t("sketchLoading")}</span> : null}
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const SketchNode = SketchNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(SketchView);
  },
});
