/**
 * Confluence HTML space export reader.
 *
 * The HTML export is a directory: `index.html` (space name and page tree),
 * one rendered HTML file per page and `attachments/<pageId>/<file>`. There is
 * no version history in this format (documented loss).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { type HtmlNode, parseHtml, textContent } from "@/lib/import/convert/html";
import type { ImportWarning } from "@/lib/import/types";

export type HtmlExportAttachment = { filename: string; filePath: string };
export type HtmlExportPage = {
  id: string;
  title: string;
  parentId: string | null;
  /** Nesting depth in the index tree; parents always come first. */
  depth: number;
  html: string;
  attachments: HtmlExportAttachment[];
};
export type HtmlExport = { spaceName: string; pages: HtmlExportPage[]; warnings: ImportWarning[] };

function anchors(node: HtmlNode, depth: number, out: { href: string; title: string; depth: number }[]): void {
  if (node.type === "text") return;
  if (node.tag === "a" && node.attrs.href) out.push({ href: node.attrs.href, title: textContent(node).trim(), depth });
  const nextDepth = ["ul", "ol"].includes(node.tag) ? depth + 1 : depth;
  for (const child of node.children) anchors(child, nextDepth, out);
}

export async function readConfluenceHtmlExport(rootDir: string): Promise<HtmlExport> {
  const root = path.resolve(rootDir);
  const warnings: ImportWarning[] = [];
  const inside = (target: string): boolean => {
    const resolved = path.resolve(target);
    return resolved === root || resolved.startsWith(`${root}${path.sep}`);
  };

  const indexSource = await readFile(path.join(root, "index.html"), "utf8");
  const index = parseHtml(indexSource);
  const title = /<title>([^<]*)<\/title>/i.exec(indexSource)?.[1]?.trim();
  const spaceName = title && title.length > 0 ? title : "Imported space";

  const links: { href: string; title: string; depth: number }[] = [];
  anchors(index, 0, links);

  const pages: HtmlExportPage[] = [];
  const lastAtDepth: (HtmlExportPage | undefined)[] = [];
  for (const link of links) {
    if (!link.href.endsWith(".html") || /^https?:/i.test(link.href)) continue;
    const file = path.join(root, link.href);
    if (!inside(file)) {
      warnings.push({ code: "html.traversal", message: `Skipped page outside the export: ${link.href}` });
      continue;
    }
    const id = path.basename(link.href, ".html");
    if (pages.some((page) => page.id === id)) continue;
    let html: string;
    try {
      html = await readFile(file, "utf8");
    } catch {
      warnings.push({ code: "html.missing-page", message: `Index links to a missing page: ${link.href}`, item: id });
      continue;
    }
    let parentId: string | null = null;
    for (let depth = link.depth - 1; depth >= 0; depth -= 1) {
      const candidate = lastAtDepth[depth];
      if (candidate) {
        parentId = candidate.id;
        break;
      }
    }
    const attachments: HtmlExportAttachment[] = [];
    const attachmentDir = path.join(root, "attachments", id);
    if (inside(attachmentDir)) {
      const entries = await readdir(attachmentDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const filePath = path.join(attachmentDir, entry.name);
        if (!inside(filePath)) {
          warnings.push({ code: "html.traversal", message: `Skipped attachment outside the export: ${entry.name}`, item: id });
          continue;
        }
        attachments.push({ filename: entry.name, filePath });
      }
    }
    const page: HtmlExportPage = { id, title: link.title || `Page ${id}`, parentId, depth: link.depth, html, attachments };
    pages.push(page);
    lastAtDepth[link.depth] = page;
    lastAtDepth.length = link.depth + 1;
  }
  return { spaceName, pages, warnings };
}
