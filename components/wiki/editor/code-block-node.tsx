"use client";

import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { CODE_LANGUAGES, lowlight, renderMermaid } from "./code-blocks";

function MermaidPreview({ source }: { source: string }) {
  const t = useTranslations("editor");
  const [result, setResult] = React.useState<{ svg?: string; failed?: boolean }>({});
  React.useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      renderMermaid(source)
        .then((svg) => !stale && setResult({ svg }))
        .catch(() => !stale && setResult({ failed: true }));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [source]);
  if (result.failed) {
    return (
      <p contentEditable={false} className="text-xs text-destructive">
        {t("mermaidInvalid")}
      </p>
    );
  }
  if (!result.svg) return null;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produced by Mermaid in strict mode
  return <div contentEditable={false} className="mermaid-diagram" dangerouslySetInnerHTML={{ __html: result.svg }} />;
}

function CodeBlockView({ node, editor, updateAttributes }: NodeViewProps) {
  const t = useTranslations("editor");
  const tc = useTranslations("common");
  const language = (node.attrs.language as string | null) ?? "plaintext";
  const source = node.textContent;
  // In read mode a valid diagram replaces its source.
  const hideSource = language === "mermaid" && !editor.isEditable;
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
      {language === "mermaid" && source.trim() ? <MermaidPreview source={source} /> : null}
    </NodeViewWrapper>
  );
}

export const CodeBlockNode = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({ lowlight, defaultLanguage: "plaintext" });
