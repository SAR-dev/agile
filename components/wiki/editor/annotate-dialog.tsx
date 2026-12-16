"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exportImage, hidesContent, type Point, paint, type Shape, type Tool, toRect } from "./annotate";

const TOOLS: Tool[] = ["arrow", "box", "text", "blur", "crop"];
const ATTACHMENT_SRC = /^\/api\/attachments\/([0-9a-fA-F-]{36})\/download$/;

type Upload = (file: File) => Promise<string | null>;

const color = () => getComputedStyle(document.documentElement).getPropertyValue("--destructive").trim();

export function AnnotateDialog({ editor, src, onClose }: { editor: Editor; src: string; onClose: () => void }) {
  const t = useTranslations("editor");
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [image, setImage] = React.useState<ImageBitmap | null>(null);
  const [shapes, setShapes] = React.useState<Shape[]>([]);
  const [draft, setDraft] = React.useState<Shape | null>(null);
  const [tool, setTool] = React.useState<Tool>("arrow");
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let stale = false;
    fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error("load failed");
        return response.blob();
      })
      .then(createImageBitmap)
      .then((bitmap) => !stale && setImage(bitmap))
      .catch(() => !stale && toast.error(t("annotateLoadFailed")));
    return () => {
      stale = true;
    };
  }, [src, t]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const all = draft ? [...shapes, draft] : shapes;
    paint(canvas, image, all, color());
    const crop = all.findLast((shape) => shape.tool === "crop");
    const ctx = canvas.getContext("2d");
    if (crop && ctx) {
      const { x, y, width, height } = toRect(crop.from, crop.to);
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(x, y, width, height);
    }
  }, [image, shapes, draft]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
    const { width, height } = event.currentTarget;
    return {
      x: clamp(((event.clientX - box.left) * width) / box.width, width),
      y: clamp(((event.clientY - box.top) * height) / box.height, height),
    };
  };

  /** Removes the unredacted file; refused while saved content still uses it, so offer a retry. */
  const discard = async (attachmentId: string) => {
    const result = await deleteAttachmentAction({ attachmentId });
    if (result.ok) {
      toast.success(t("originalDeleted"));
      return;
    }
    toast.warning(t("originalKept"), {
      description: result.error?.message,
      duration: Number.POSITIVE_INFINITY,
      action: { label: t("deleteOriginal"), onClick: () => void discard(attachmentId) },
    });
  };

  const save = async () => {
    if (!image) return;
    setSaving(true);
    try {
      const upload = (editor.storage as unknown as { diagramStorage?: { uploadDiagramFile?: Upload } }).diagramStorage?.uploadDiagramFile;
      const blob = await exportImage(image, shapes, color());
      const id = blob && upload ? await upload(new File([blob], "annotated.png", { type: "image/png" })) : null;
      if (!id) throw new Error("upload failed");
      const { tr, doc } = editor.state;
      doc.descendants((node, pos) => {
        if (node.type.name === "image" && node.attrs.src === src) {
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: `/api/attachments/${id}/download` });
        }
      });
      editor.view.dispatch(tr);
      const original = ATTACHMENT_SRC.exec(src)?.[1];
      if (original && hidesContent(shapes)) void discard(original);
      onClose();
    } catch {
      toast.error(t("annotateSaveFailed"));
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("annotate")}</DialogTitle>
          <DialogDescription>{t("annotateWarning")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {TOOLS.map((name) => (
            <Button key={name} type="button" size="sm" variant={tool === name ? "default" : "secondary"} onClick={() => setTool(name)}>
              {t(`annotateTools.${name}`)}
            </Button>
          ))}
          <Button type="button" size="sm" variant="secondary" disabled={!shapes.length} onClick={() => setShapes(shapes.slice(0, -1))}>
            {t("undo")}
          </Button>
          {tool === "text" ? (
            <input
              className="rounded-md border border-border bg-card px-2 text-sm"
              aria-label={t("annotateText")}
              placeholder={t("annotateText")}
              value={text}
              maxLength={100}
              onChange={(event) => setText(event.target.value)}
            />
          ) : null}
        </div>
        <canvas
          ref={canvasRef}
          aria-label={t("annotate")}
          className="h-auto max-w-full touch-none cursor-crosshair border border-border"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const at = point(event);
            setDraft({ tool, from: at, to: at, text });
          }}
          onPointerMove={(event) => draft && setDraft({ ...draft, to: point(event) })}
          onPointerUp={(event) => {
            if (!draft) return;
            const shape = { ...draft, to: point(event) };
            const { width, height } = toRect(shape.from, shape.to);
            const valid = shape.tool === "text" ? !!shape.text?.trim() : width > 4 || height > 4;
            if (valid) setShapes([...shapes, shape]);
            setDraft(null);
          }}
        />
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
            {t("annotateCancel")}
          </Button>
          <Button type="button" disabled={saving || !shapes.length} onClick={() => void save()}>
            {t("annotateSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
