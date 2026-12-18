"use client";

import type { JSONContent } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTemplateFromPageAction } from "@/app/actions/wiki-pages";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { PageTemplate } from "./editor-dialogs";
import type { EditorRef } from "./editor-ref";

type UseTemplateDialogsOptions = {
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  /** The page title, used as the template name fallback. */
  title: string;
  templates: PageTemplate[];
  editorRef: EditorRef;
  /** Called after a template was inserted into the editor. */
  onInserted: () => void;
};

/** State and actions behind the "insert template" and "save as template" dialogs. */
export function useTemplateDialogs({ workspaceId, spaceKey, pageId, title, templates, editorRef, onInserted }: UseTemplateDialogsOptions) {
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const [insertOpen, setInsertOpen] = React.useState(false);
  const [insertTemplateId, setInsertTemplateId] = React.useState<string | null>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = React.useState(false);
  const [templateName, setTemplateName] = React.useState(title);
  const [templateDescription, setTemplateDescription] = React.useState("");
  const [savingTemplate, setSavingTemplate] = React.useState(false);

  const insertTemplate = () => {
    const current = editorRef.current;
    const template = templates.find((item) => item.id === insertTemplateId);
    const nodes = template?.contentJson?.content;
    if (!current || !Array.isArray(nodes) || nodes.length === 0) {
      toast.error(t("templateNoContent"));
      return;
    }
    current
      .chain()
      .focus()
      .insertContent(nodes as JSONContent[])
      .run();
    setInsertOpen(false);
    onInserted();
  };

  const saveAsTemplate = async () => {
    const current = editorRef.current;
    if (!current) return;
    setSavingTemplate(true);
    const result = await createTemplateFromPageAction({
      workspaceId,
      spaceKey,
      pageId,
      name: templateName.trim() || title,
      description: templateDescription.trim() || null,
      contentJson: plainEditorJson(current),
    });
    setSavingTemplate(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    setSaveTemplateOpen(false);
    toast.success(t("templateSaved"));
  };

  return {
    insertOpen,
    setInsertOpen,
    insertTemplateId,
    setInsertTemplateId,
    insertTemplate,
    saveTemplateOpen,
    setSaveTemplateOpen,
    templateName,
    setTemplateName,
    templateDescription,
    setTemplateDescription,
    savingTemplate,
    saveAsTemplate,
  };
}
