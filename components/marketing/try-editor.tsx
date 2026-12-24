"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { type EditorJson, EditorShell } from "@/components/wiki/editor-shell";
import { RICH } from "./highlight";
import { SectionHeading } from "./sections";

const SAMPLE_IMAGE_URL = "/showcase/sample-upload.svg";

/** Sample ticket description the visitor can immediately type over. Module-level so its identity (and JSON key) stays stable across renders. */
const EDITOR_CONTENT: EditorJson = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Checkout is dropping carts on Safari. Repro: add an item, then pay — the spinner never resolves." }],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Happens only with saved cards", marks: [{ type: "bold" }] }] }],
        },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Works in Chrome and Firefox" }] }] },
      ],
    },
    { type: "image", attrs: { src: SAMPLE_IMAGE_URL, alt: "checkout-error.svg" } },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Logs attached. Try selecting this text and formatting it — " },
        { type: "text", text: "bold", marks: [{ type: "bold" }] },
        { type: "text", text: ", paste a screenshot, or drop an image anywhere in this editor." },
      ],
    },
  ],
};

/**
 * Sample wiki page for the right-hand editor: the same editor renders
 * Mermaid and PlantUML from plain code blocks. Module-level for the same
 * reason as EDITOR_CONTENT.
 */
const DIAGRAM_CONTENT: EditorJson = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Checkout flow" }] },
    {
      type: "codeBlock",
      attrs: { language: "mermaid" },
      content: [
        {
          type: "text",
          text: "flowchart LR\n  A[Cart] --> B[Checkout]\n  B --> C{Payment}\n  C -->|ok| D[Order placed]\n  C -->|declined| E[Another card]",
        },
      ],
    },
    {
      type: "codeBlock",
      attrs: { language: "plantuml" },
      content: [
        {
          type: "text",
          text: "@startuml\nUser -> Web: open checkout\nWeb -> API: create order\nAPI --> Web: 201 created\nWeb --> User: confirmation screen\n@enduml",
        },
      ],
    },
  ],
};

/**
 * Interactive landing demo: the real description editor (left) beside the
 * same editor drawing Mermaid and PlantUML diagrams from plain code blocks
 * (right). Browser-local only — nothing is uploaded.
 */
export function TryEditor() {
  const t = useTranslations("landing");
  const objectUrlsRef = React.useRef<Set<string>>(new Set());

  // Release every locally inserted image URL when the demo unmounts.
  React.useEffect(
    () => () => {
      for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const fakeUploadImage = async (file: File): Promise<string | null> => {
    if (!file.type.startsWith("image/")) return null;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    return url;
  };

  return (
    <section aria-labelledby="try-editor-title" className="border-b border-border py-14 md:py-20">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8 px-5">
        <SectionHeading id="try-editor-title" eyebrow={t("tryEditorEyebrow")} title={t("tryEditorTitle")}>
          {t.rich("tryEditorHint", RICH)}
        </SectionHeading>

        {/* Equal heights: the cards stretch to the taller editor, and each shell fills its card,
            so the spare space lands in the shorter editor's content area instead of under its footer. */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="flex flex-col rounded-xl border border-border bg-card p-3 shadow-sm">
            <EditorShell
              className="min-h-0 flex-1 [&>.wiki-prose]:flex-1"
              content={EDITOR_CONTENT}
              onChange={() => undefined}
              onUploadImage={fakeUploadImage}
            />
          </div>
          <div className="flex flex-col rounded-xl border border-border bg-card p-3 shadow-sm">
            <EditorShell className="min-h-0 flex-1 [&>.wiki-prose]:flex-1" content={DIAGRAM_CONTENT} onChange={() => undefined} />
          </div>
        </div>
      </div>
    </section>
  );
}
