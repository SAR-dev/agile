"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { type EditorJson, EditorShell } from "@/components/wiki/editor-shell";
import { SectionHeading } from "./sections";

const SAMPLE_IMAGE_URL = "/showcase/sample-upload.svg";

/** Sample issue description the visitor can immediately type over. Module-level so its identity (and JSON key) stays stable across renders. */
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
 * Interactive landing demo: the real description editor with a fake,
 * browser-local image pipeline (object URLs only — nothing is uploaded).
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
          {t("tryEditorHint")}
        </SectionHeading>

        <div className="w-full max-w-[820px] rounded-xl border border-border bg-card p-3 shadow-sm">
          <EditorShell content={EDITOR_CONTENT} onChange={() => undefined} onUploadImage={fakeUploadImage} />
        </div>
      </div>
    </section>
  );
}
