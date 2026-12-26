// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * jsdom has no 2D canvas, and Excalidraw touches one while loading and when
 * measuring text. A no-op context is enough for scenes without text.
 */
function fakeContext() {
  const target: Record<string | symbol, unknown> = {
    canvas: { width: 0, height: 0 },
    measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
  };
  return new Proxy(target, { get: (t, key) => (key in t ? t[key] : () => undefined), set: () => true });
}

afterEach(() => vi.restoreAllMocks());

describe("sketch SVG round trip (real Excalidraw)", () => {
  it("exports a scene to an SVG that loads back with the same elements", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => fakeContext()) as never);
    const { convertToExcalidrawElements, exportToSvg, loadFromBlob } = await import("@excalidraw/excalidraw");
    const elements = convertToExcalidrawElements([
      { type: "rectangle", x: 10, y: 10, width: 120, height: 60 },
      { type: "arrow", x: 140, y: 40, width: 80, height: 0 },
    ]);

    // The same options the editor uses when saving (see components/tickets/sketch-canvas.tsx).
    const svg = await exportToSvg({
      elements,
      appState: { exportEmbedScene: true, exportBackground: true, exportWithDarkMode: false },
      files: {},
      exportPadding: 16,
      skipInliningFonts: true,
    });
    const text = new XMLSerializer().serializeToString(svg);

    expect(text.startsWith("<svg")).toBe(true);
    expect(text).toContain("payload-start"); // the embedded scene that makes it editable later
    expect(text).not.toContain("<script");

    const restored = await loadFromBlob(new Blob([text], { type: "image/svg+xml" }), null, null);
    expect(restored.elements.map((element) => element.type)).toEqual(["rectangle", "arrow"]);
  });

  it("refuses an SVG that carries no scene, so a foreign image is never opened as a sketch", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => fakeContext()) as never);
    const { loadFromBlob } = await import("@excalidraw/excalidraw");
    const plain = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'], { type: "image/svg+xml" });
    await expect(loadFromBlob(plain, null, null)).rejects.toThrow();
  });
});
