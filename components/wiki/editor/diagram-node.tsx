"use client";

import type { Editor } from "@tiptap/react";
import { Extension, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { DiagramBlock } from "@/components/tickets/diagram-block";
import { DiagramEditorFrame } from "@/components/tickets/diagram-editor-frame";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl } from "@/lib/attachments/urls";
import { MAX_DIAGRAM_XML_CHARS } from "@/lib/editor/diagram-protocol";
import { type DiagramAttrs, DiagramNodeBase } from "./diagram-node-base";

export type { DiagramAttrs };

/** Storage the node view reads: uploads an exported diagram file and resolves with the new attachment id. */
export type DiagramStorage = {
  uploadDiagramFile?: (file: File) => Promise<string | null>;
};

/**
 * Editor storage extension carrying the diagram upload callback. Installed by
 * useWikiEditor, which derives it from the surface's existing onUploadImage
 * (two-phase upload already scoped to the current page/ticket parent), so the
 * node view needs no new endpoint and no caller changes. Storage-only: it
 * adds no nodes/marks, so schema parity with the server list is unaffected.
 */
export const DiagramStorageExtension = Extension.create({
  name: "diagramStorage",

  addStorage() {
    return {} as DiagramStorage;
  },
});

/** The editor's upload callback; sketches reuse it, since both save an exported file as an attachment. */
export function diagramStorage(editor: Editor): DiagramStorage {
  return ((editor.storage as unknown as Record<string, unknown>).diagramStorage as DiagramStorage | undefined) ?? {};
}

/**
 * Insert a placeholder diagram node and select it; the node view opens the
 * editor overlay for a placeholder (empty attachmentId) once selected. On
 * cancel the node view deletes the node, so a placeholder never persists.
 */
export function insertDiagramBlock(editor: Editor): void {
  // No explicit node selection afterwards: the placeholder's node view opens
  // the editor overlay on mount (see DiagramView), and selecting by a
  // pre-insert captured position is fragile once focus() moves the cursor.
  editor
    .chain()
    .focus()
    .insertContent({ type: "diagram", attrs: { attachmentId: "", caption: "" } })
    .run();
}

function DiagramView({ editor, node, updateAttributes, deleteNode, getPos }: NodeViewProps) {
  const t = useTranslations("editor");
  const attrs = node.attrs as DiagramAttrs;
  const attachmentId = typeof attrs.attachmentId === "string" ? attrs.attachmentId : "";
  const caption = typeof attrs.caption === "string" ? attrs.caption : "";
  const editable = editor.isEditable;
  const [open, setOpen] = React.useState(false);
  const [initialXml, setInitialXml] = React.useState<string | null>(null);
  const [loadingXml, setLoadingXml] = React.useState(false);
  const openRequestedRef = React.useRef(false);

  const openEditor = React.useCallback(async () => {
    if (openRequestedRef.current) return;
    openRequestedRef.current = true;
    if (!attachmentId) {
      setInitialXml(null);
      setOpen(true);
      return;
    }
    setLoadingXml(true);
    try {
      const response = await fetch(attachmentDownloadUrl(attachmentId), { headers: { accept: "image/svg+xml, image/png, */*" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_DIAGRAM_XML_CHARS) throw new Error("diagram too large");
      setInitialXml(text);
      setOpen(true);
    } catch {
      toast.error(t("diagramLoadFailed"));
      openRequestedRef.current = false;
    } finally {
      setLoadingXml(false);
    }
  }, [attachmentId, t]);

  // A freshly inserted placeholder (empty attachmentId — a state the shared
  // validator rejects for persistence, so it can only be transient) opens
  // the editor right away on mount. Double-click / Edit use openEditor below.
  React.useEffect(() => {
    if (!attachmentId && editable) {
      void openEditor();
    }
  }, [attachmentId, editable, openEditor]);

  if (!editable && !attachmentId) return null;

  const src = attachmentId ? attachmentDownloadUrl(attachmentId) : null;

  const handleSave = async (file: File) => {
    const upload = diagramStorage(editor).uploadDiagramFile;
    if (!upload) throw new Error("no diagram upload available on this surface");
    const newId = await upload(file);
    if (!newId) throw new Error("diagram upload failed");
    updateAttributes({ attachmentId: newId });
  };

  const handleCancel = () => {
    openRequestedRef.current = false;
    // Placeholder nodes exist only until their first save: cancel removes them.
    if (!attachmentId) deleteNode();
  };

  const pos = typeof getPos === "function" ? getPos() : undefined;

  return (
    <NodeViewWrapper data-diagram-node={pos ?? undefined} className="my-2">
      <DiagramBlock
        src={src}
        caption={caption}
        placeholderLabel={t("diagramPlaceholder")}
        onEdit={editable ? () => void openEditor() : undefined}
        onDoubleClick={editable ? () => void openEditor() : undefined}
      />
      <DiagramEditorFrame
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) openRequestedRef.current = false;
        }}
        initialXml={initialXml}
        caption={caption}
        onSave={handleSave}
        onCancel={handleCancel}
      />
      {loadingXml ? <span className="sr-only">{t("diagramLoading")}</span> : null}
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const DiagramNode = DiagramNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(DiagramView);
  },
});

export { attachmentIdFromDownloadUrl };
