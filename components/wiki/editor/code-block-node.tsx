"use client";

import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { Copy } from "lucide-react";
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
  return (
    <div contentEditable={false} className="code-block-preview">
      {result.failed ? (
        <p className="code-block-error">{t(language === "mermaid" ? "mermaidInvalid" : "plantumlInvalid")}</p>
      ) : result.figure ? (
        <div ref={mount} />
      ) : null}
    </div>
  );
}

function CodeBlockView({ node, editor, getPos, updateAttributes }: NodeViewProps) {
  const t = useTranslations("editor");
  const tc = useTranslations("common");
  const language = (node.attrs.language as string | null) ?? "plaintext";
  const source = node.textContent;
  const [failed, setFailed] = React.useState(false);
  // Existing content opens as a preview; a new, empty block opens as code.
  const [view, setView] = React.useState<"preview" | "code">(() => (source.trim() ? "preview" : "code"));
  const hasPreview = isDiagramLanguage(language) && Boolean(source.trim());

  const cursorInside = React.useCallback(() => {
    const pos = getPos();
    if (typeof pos !== "number") return false;
    const size = editor.state.doc.nodeAt(pos)?.nodeSize ?? 0;
    const { from, to } = editor.state.selection;
    return from > pos && to < pos + size;
  }, [editor, getPos]);

  // Never let someone move or type inside source they cannot see.
  React.useEffect(() => {
    const onTransaction = ({ transaction }: { transaction: { selectionSet: boolean; docChanged: boolean } }) => {
      if ((transaction.selectionSet || transaction.docChanged) && editor.isFocused && cursorInside()) setView("code");
    };
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [editor, cursorInside]);

  const showPreview = () => {
    if (cursorInside()) editor.commands.blur();
    setView("preview");
  };

  return (
    <NodeViewWrapper className="code-block" data-view={hasPreview ? view : undefined} data-failed={hasPreview && failed ? "" : undefined}>
      <div contentEditable={false} className="code-block-header">
        {editor.isEditable ? (
          <select
            className="code-block-language"
            aria-label={t("codeLanguage")}
            value={language}
            onChange={(e) => updateAttributes({ language: e.target.value })}
          >
            {CODE_LANGUAGES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <span className="code-block-language">{language}</span>
        )}
        <div className="code-block-actions">
          {hasPreview ? (
            <>
              <button type="button" className="code-block-button" aria-pressed={view === "preview"} onClick={showPreview}>
                {t("codePreview")}
              </button>
              <button type="button" className="code-block-button" aria-pressed={view === "code"} onClick={() => setView("code")}>
                {t("codeSource")}
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="code-block-button"
            aria-label={t("copyCode")}
            title={t("copyCode")}
            onClick={() => void navigator.clipboard.writeText(source).catch(() => toast.error(tc("copyFailed")))}
          >
            <Copy className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" />
      </pre>
      {isDiagramLanguage(language) && hasPreview ? (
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
