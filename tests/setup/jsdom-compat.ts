/**
 * jsdom 26 (pinned so the production server can load it where `require(esm)`
 * is unavailable) lacks a few browser APIs that components under test use.
 * Each shim is the minimum the tests need - never a fake of app behaviour.
 */

if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    window.matchMedia = (query: string): MediaQueryList =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }
  if (typeof window.PointerEvent === "undefined") {
    // Radix menus listen for pointerdown; a MouseEvent carrying the same fields is enough.
    window.PointerEvent = window.MouseEvent as unknown as typeof PointerEvent;
  }
  if (!Element.prototype.hasPointerCapture) {
    // Radix Select checks pointer capture before opening its options list.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => undefined;
    Element.prototype.releasePointerCapture = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
  }
  if (typeof window.ResizeObserver === "undefined") {
    // cmdk (slash/emoji/mention pickers) observes its list container.
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (typeof Range !== "undefined" && typeof Range.prototype.getClientRects !== "function") {
    // ProseMirror positions floating menus and restores selections through Range rects.
    const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
    Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
  }
}

if (typeof Blob !== "undefined" && typeof Blob.prototype.text !== "function") {
  Blob.prototype.text = function text(this: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("Could not read the blob"));
      reader.readAsText(this);
    });
  };
}
