import { describe, expect, it } from "vitest";
import { hidesContent, type Shape, toRect } from "@/components/wiki/editor/annotate";

const shape = (tool: Shape["tool"]): Shape => ({ tool, from: { x: 0, y: 0 }, to: { x: 1, y: 1 } });

describe("screenshot annotation", () => {
  it("normalizes a rectangle dragged in any direction", () => {
    expect(toRect({ x: 10, y: 8 }, { x: 2, y: 3 })).toEqual({ x: 2, y: 3, width: 8, height: 5 });
  });

  it("flags blur and crop as hiding content", () => {
    expect(hidesContent([shape("arrow"), shape("box")])).toBe(false);
    expect(hidesContent([shape("blur")])).toBe(true);
    expect(hidesContent([shape("crop")])).toBe(true);
  });
});
