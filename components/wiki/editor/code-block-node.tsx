"use client";

import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { CODE_LANGUAGES, type DiagramLanguage, isDiagramLanguage, lowlight, renderDiagram } from "./code-blocks";

function DiagramPreview({
  language,
  source,
  onFailedChange,
}: {
  language: DiagramLanguage;
  source: string;
  onFailedChange: (failed: boolean) => void;
}) {
  const t = useTranslations("editor");
  const [result, setResult] = React.useState<{ figure?: HTMLElement; failed?: boolean }>({});
  React.useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      renderDiagram(language, source)
        .then((figure) => {
          if (stale) return;
          setResult({ figure });
          onFailedChange(false);
        })
        .catch(() => {
          if (stale) return;
          setResult({ failed: true });
          onFailedChange(true);
        });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [language, source, onFailedChange]);
  const mount = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (node && result.figure) node.replaceChildren(result.figure);
    },
    [result.figure],
  );
  if (result.failed) {
    return (
      <p contentEditable={false} className="text-xs text-destructive">
        {t(language === "mermaid" ? "mermaidInvalid" : "plantumlInvalid")}
      </p>
    );
  }
  if (!result.figure) return null;
  return <div contentEditable={false} ref={mount} />;
}

function CodeBlockView({ node, editor, updateAttributes }: NodeViewProps) {
  const t = useTranslations("editor");
  const tc = useTranslations("common");
  const language = (node.attrs.language as string | null) ?? "plaintext";
  const source = node.textContent;
  const [failed, setFailed] = React.useState(false);
  // In read mode a diagram replaces its source, unless it could not be drawn.
  const hideSource = isDiagramLanguage(language) && !editor.isEditable && !failed;
  return (
    <NodeViewWrapper className="code-block">
      <div contentEditable={false} className="flex justify-end gap-2 text-xs">
        {editor.isEditable ? (
          <select aria-label={t("codeLanguage")} value={language} onChange={(e) => updateAttributes({ language: e.target.value })}>
            {CODE_LANGUAGES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" onClick={() => void navigator.clipboard.writeText(source).catch(() => toast.error(tc("copyFailed")))}>
          {t("copyCode")}
        </button>
      </div>
      <pre className={hideSource ? "sr-only" : undefined}>
        <NodeViewContent<"code"> as="code" />
      </pre>
      {isDiagramLanguage(language) && source.trim() ? (
        <DiagramPreview key={language} language={language} source={source} onFailedChange={setFailed} />
      ) : null}
    </NodeViewWrapper>
  );
}

export const CodeBlockNode = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({ lowlight, defaultLanguage: "plaintext" });
