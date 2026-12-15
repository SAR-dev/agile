"use client";

import { FileText, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Lightbox, toLightboxItem } from "@/components/issues/lightbox";
import { Button } from "@/components/ui/button";
import { type EditorJson, EditorShell } from "@/components/wiki/editor-shell";
import { formatBytes } from "@/lib/format/bytes";
import { cn } from "@/lib/utils";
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

type DemoFile = { id: string; name: string; size: number; kind: "image" | "file"; url?: string };

/**
 * Interactive landing demo: the real description editor with a fake,
 * browser-local image pipeline (object URLs only — nothing is uploaded),
 * plus a standalone fake uploader whose previews open in the lightbox.
 */
export function TryEditor() {
  const t = useTranslations("landing");
  const objectUrlsRef = React.useRef<Set<string>>(new Set());
  const [files, setFiles] = React.useState<DemoFile[]>([]);
  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const trackUrl = (url: string) => {
    objectUrlsRef.current.add(url);
    return url;
  };

  // Release every local preview URL when the demo unmounts.
  React.useEffect(
    () => () => {
      for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const fakeUploadImage = async (file: File): Promise<string | null> => {
    if (!file.type.startsWith("image/")) return null;
    return trackUrl(URL.createObjectURL(file));
  };

  const addFiles = (picked: FileList | File[]) => {
    const next: DemoFile[] = Array.from(picked).map((file, index) => {
      const isImage = file.type.startsWith("image/");
      return {
        id: `demo-${Date.now()}-${index}-${file.name}`,
        name: file.name || "image.png",
        size: file.size,
        kind: isImage ? "image" : "file",
        url: isImage ? trackUrl(URL.createObjectURL(file)) : undefined,
      };
    });
    if (next.length > 0) setFiles((current) => [...current, ...next]);
  };

  const removeFile = (id: string) => {
    setFiles((current) => {
      const target = current.find((file) => file.id === id);
      if (target?.url) {
        URL.revokeObjectURL(target.url);
        objectUrlsRef.current.delete(target.url);
      }
      return current.filter((file) => file.id !== id);
    });
  };

  const images = files.filter((file) => file.kind === "image" && file.url);
  const lightboxItems = images.map((file) =>
    toLightboxItem({ id: file.id, name: file.name, kind: "image", size: file.size, previewUrl: file.url, downloadUrl: file.url }),
  );

  return (
    <section aria-labelledby="try-editor-title" className="border-b border-border py-14 md:py-20">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8 px-5">
        <SectionHeading id="try-editor-title" eyebrow={t("tryEditorEyebrow")} title={t("tryEditorTitle")}>
          {t("tryEditorHint")}
        </SectionHeading>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <EditorShell content={EDITOR_CONTENT} onChange={() => undefined} onUploadImage={fakeUploadImage} />
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed bg-card px-4 py-8 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40",
                dragActive ? "border-primary bg-primary-subtle" : "border-border hover:border-border-strong",
              )}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                addFiles(event.dataTransfer.files);
              }}
              onPaste={(event) => {
                const pasted = Array.from(event.clipboardData.files);
                if (pasted.length > 0) {
                  event.preventDefault();
                  addFiles(pasted);
                }
              }}
            >
              <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">{t("tryEditorUploadTitle")}</span>
              <span className="text-xs text-muted-foreground">{t("tryEditorDropHint")}</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="sr-only"
              aria-label={t("tryEditorAttachAria")}
              onChange={(event) => {
                addFiles(event.target.files ?? []);
                event.target.value = "";
              }}
            />
            <p className="text-xs text-muted-foreground">{t("tryEditorUploadHint")}</p>

            {files.length === 0 ? (
              <p className="rounded-lg border border-border bg-muted px-3 py-4 text-xs text-muted-foreground">{t("tryEditorEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label={t("tryEditorUploadTitle")}>
                {files.map((file) => (
                  <li key={file.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5">
                    {file.kind === "image" && file.url ? (
                      <button
                        type="button"
                        className="shrink-0 cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                        aria-label={file.name}
                        onClick={() =>
                          setLightboxIndex(
                            Math.max(
                              images.findIndex((image) => image.id === file.id),
                              0,
                            ),
                          )
                        }
                      >
                        {/* biome-ignore lint/performance/noImgElement: local object-URL preview, next/image cannot optimize blob URLs */}
                        <img src={file.url} alt="" className="size-10 rounded-md object-cover" />
                      </button>
                    ) : (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
                        <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{file.name}</span>
                      <span className="block text-xs text-muted-foreground">{formatBytes(file.size)}</span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("tryEditorRemove", { name: file.name })}
                      onClick={() => removeFile(file.id)}
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{t("tryEditorLocalOnly")}</p>
          </div>
        </div>
      </div>

      {lightboxItems.length > 0 ? (
        <Lightbox
          items={lightboxItems}
          index={lightboxIndex ?? 0}
          onIndexChange={setLightboxIndex}
          open={lightboxIndex !== null}
          onOpenChange={(open) => !open && setLightboxIndex(null)}
        />
      ) : null}
    </section>
  );
}
