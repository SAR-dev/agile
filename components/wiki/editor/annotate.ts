export type Tool = "arrow" | "box" | "text" | "blur" | "crop";
export type Point = { x: number; y: number };
export type Shape = { tool: Tool; from: Point; to: Point; text?: string };
export type Rect = { x: number; y: number; width: number; height: number };

export function toRect(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

/** Blur and crop hide content, so the original must not stay around. */
export function hidesContent(shapes: readonly Shape[]): boolean {
  return shapes.some((shape) => shape.tool === "blur" || shape.tool === "crop");
}

/** Averages the region down to very few pixels, so text underneath cannot be recovered. */
function blur(ctx: CanvasRenderingContext2D, { x, y, width, height }: Rect): void {
  if (width < 1 || height < 1) return;
  const block = Math.max(24, Math.min(width, height));
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(width / block));
  small.height = Math.max(1, Math.round(height / block));
  small.getContext("2d")?.drawImage(ctx.canvas, x, y, width, height, 0, 0, small.width, small.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, x, y, width, height);
  ctx.imageSmoothingEnabled = true;
}

export function paint(canvas: HTMLCanvasElement, image: ImageBitmap, shapes: readonly Shape[], color: string): void {
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);
  const line = Math.max(3, Math.round(image.width / 300));
  ctx.lineWidth = line;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.font = `600 ${line * 6}px sans-serif`;
  for (const { tool, from, to, text } of shapes) {
    const rect = toRect(from, to);
    if (tool === "blur") blur(ctx, rect);
    if (tool === "box") ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    if (tool === "text" && text) ctx.fillText(text, to.x, to.y);
    if (tool === "arrow") {
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const head = line * 5;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      for (const side of [-1, 1]) {
        ctx.moveTo(to.x, to.y);
        ctx.lineTo(to.x - head * Math.cos(angle + (side * Math.PI) / 6), to.y - head * Math.sin(angle + (side * Math.PI) / 6));
      }
      ctx.stroke();
    }
  }
}

/** The final picture: every shape drawn, then cut to the last crop. */
export function exportImage(image: ImageBitmap, shapes: readonly Shape[], color: string): Promise<Blob | null> {
  const full = document.createElement("canvas");
  paint(full, image, shapes, color);
  const crop = shapes.findLast((shape) => shape.tool === "crop");
  const rect = crop ? toRect(crop.from, crop.to) : { x: 0, y: 0, width: full.width, height: full.height };
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(rect.width));
  out.height = Math.max(1, Math.round(rect.height));
  out.getContext("2d")?.drawImage(full, rect.x, rect.y, rect.width, rect.height, 0, 0, out.width, out.height);
  return new Promise((resolve) => out.toBlob(resolve, "image/png"));
}
