"use client";

import { Check, GitBranch, GitMerge, History, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { type EditorJson, EditorShell } from "@/components/wiki/editor-shell";
import { RICH } from "./highlight";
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
 * Interactive landing demo: the real description editor (left) with a
 * browser-local fake image pipeline (object URLs only — nothing is
 * uploaded), beside a Git-like wiki versioning promotion (right).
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

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <EditorShell content={EDITOR_CONTENT} onChange={() => undefined} onUploadImage={fakeUploadImage} />
          </div>

          <aside aria-labelledby="git-wiki-title" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-md bg-primary-subtle text-primary-strong">
                <GitBranch className="size-4" aria-hidden="true" />
              </span>
              <h3 id="git-wiki-title" className="text-base font-semibold">
                {t("gitWikiTitle")}
              </h3>
            </div>
            <p className="text-sm text-muted-foreground">{t.rich("gitWikiHint", RICH)}</p>
            <ul className="flex flex-col gap-2.5 text-sm">
              {[
                { icon: GitMerge, text: t("gitWikiPointMerge") },
                { icon: Check, text: t("gitWikiPointConflict") },
                { icon: RotateCcw, text: t("gitWikiPointRollback") },
                { icon: History, text: t("gitWikiPointHistory") },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2">
                  <Icon className="mt-0.5 size-4 shrink-0 text-primary-strong" aria-hidden="true" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
            <div className="relative mt-1 flex flex-col gap-3 border-t border-border pt-4" aria-hidden="true">
              <span className="absolute top-6 bottom-2 left-[7px] w-px bg-border" />
              {[
                { version: "v3", label: t("gitWikiMerged"), current: true },
                { version: "v2", label: t("gitWikiPublished"), current: false },
                { version: "v1", label: t("gitWikiCreated"), current: false },
              ].map(({ version, label, current }) => (
                <div key={version} className="relative flex items-center gap-3 pl-0.5">
                  <span
                    className={
                      current
                        ? "z-10 flex size-3.5 shrink-0 items-center justify-center rounded-full bg-primary ring-4 ring-primary-subtle"
                        : "z-10 flex size-3.5 shrink-0 items-center justify-center rounded-full border border-border-strong bg-background"
                    }
                  />
                  <span className="font-mono text-xs font-semibold">{version}</span>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
