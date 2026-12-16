/**
 * Pure helpers for the sketch block (Excalidraw). Kept free of React and of the
 * Excalidraw package itself so the validator, the node and the tests can share
 * them without pulling the editor bundle in.
 *
 * A sketch is stored exactly like a draw.io diagram: the document holds only an
 * attachment id, and the attachment is an SVG whose embedded scene
 * (`exportEmbedScene`) lets Excalidraw load it back for editing.
 */

/** Where the self-hosted Excalidraw fonts live (`public/excalidraw-assets`). */
export const SKETCH_ASSET_PATH = "/excalidraw-assets/";

/** Largest stored sketch the editor will load back for editing (the default per-file upload limit). */
export const MAX_SKETCH_SVG_CHARS = 25 * 1024 * 1024;

/** File name given to a saved sketch. */
export const SKETCH_FILE_NAME = "sketch.svg";

/** Excalidraw language codes for the locales the app ships. Anything else falls back to English. */
const LANG_CODES: Record<string, string> = { en: "en", ja: "ja-JP" };

export function sketchLangCode(locale: string): string {
  return LANG_CODES[locale] ?? "en";
}

/** True when `text` looks like a standalone SVG document (an optional XML prolog, then `<svg`). */
export function isSvgText(text: string): boolean {
  const withoutProlog = text.trim().replace(/^(?:(?:<\?xml[\s\S]*?\?>|<!DOCTYPE[^>]*>)\s*)+/i, "");
  return /^<svg[\s>]/i.test(withoutProlog);
}

/** Wraps exported SVG text in the file that gets uploaded as the sketch attachment. */
export function sketchFile(svgText: string): File {
  return new File([svgText], SKETCH_FILE_NAME, { type: "image/svg+xml" });
}
