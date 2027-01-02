import "server-only";

import { createRequire } from "node:module";
import { join } from "node:path";
import { generateHTML, type JSONContent } from "@tiptap/core";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { PAGE_LINK_ID } from "./content";
import { headingIdsForTitles } from "./headings";
import type { PageLinkTarget } from "./page-links";
import { sanitizeHtml } from "./sanitize-html";

/**
 * Server-side TipTap HTML rendering for wiki reading views.
 *
 * generateHTML (ProseMirror DOMSerializer) and sanitizeHtml (DOMParser)
 * both need a DOM, which Node lacks — previously the published page was
 * generated in a client effect, so reads flashed a false empty state and
 * paid the editor bundle on every view. A single lazily-created jsdom
 * instance provides the globals here; renderers are stateless per call,
 * so concurrent requests can share it safely.
 */
type JsdomModule = typeof import("jsdom");

/**
 * Load jsdom through Node's runtime require instead of a static import:
 * Turbopack turns the static import into a hashed external module id
 * (`jsdom-<hash>`) that the standalone server cannot resolve in production.
 */
const { JSDOM } = createRequire(join(process.cwd(), "package.json"))("jsdom") as JsdomModule;

let dom: InstanceType<JsdomModule["JSDOM"]> | null = null;

function ensureDom(): InstanceType<JsdomModule["JSDOM"]> {
  if (dom) return dom;
  dom = new JSDOM("");
  const globals = globalThis as Record<string, unknown>;
  globals.window = dom.window;
  globals.document = dom.window.document;
  globals.DOMParser = dom.window.DOMParser;
  globals.Node = dom.window.Node;
  globals.Element = dom.window.Element;
  globals.HTMLElement = dom.window.HTMLElement;
  globals.NodeFilter = dom.window.NodeFilter;
  return dom;
}

/** A page link resolved for one viewer: the label to draw and, when readable, where it goes. */
export type PageLinkRender = {
  label: string;
  state: "ok" | "archived" | "restricted" | "deleted" | "missing";
  href?: string;
};

/**
 * Turn raw resolutions into what the renderer and the editor draw: readable
 * pages get their title and a link, everything else a neutral, localized
 * label with no title and no href.
 */
export function pageLinkRenderMap(
  targets: ReadonlyMap<string, PageLinkTarget>,
  options: {
    workspaceSlug: string;
    labels: { restricted: string; deleted: string; missing: string; archived: (title: string) => string };
  },
): Map<string, PageLinkRender> {
  const views = new Map<string, PageLinkRender>();
  for (const [pageId, target] of targets) {
    if (target.state === "ok") {
      views.set(pageId, {
        label: target.archived ? options.labels.archived(target.title) : target.title,
        state: target.archived ? "archived" : "ok",
        href: `/w/${options.workspaceSlug}/wiki/${target.spaceKey}/${pageId}`,
      });
      continue;
    }
    views.set(pageId, {
      label:
        target.state === "restricted"
          ? options.labels.restricted
          : target.state === "deleted"
            ? options.labels.deleted
            : options.labels.missing,
      state: target.state,
    });
  }
  return views;
}

export type WikiRenderOptions = {
  /** Batched resolution of every `pageLink` id in the document. */
  pageLinks?: ReadonlyMap<string, PageLinkRender>;
  /** Title above the table of contents; omitted when there is none. */
  tocLabel?: string;
  /** Title above the child-pages list; omitted when there is none. */
  childPagesLabel?: string;
  /** Direct children of the page, already ordered and ACL-filtered, with their hrefs. */
  childPages?: { id: string; title: string; href: string }[];
};

/** Anchor ids for the document's h1-h3, assigned here so TOC links and deep links work before hydration. */
function assignHeadingIds(root: Element): { id: string; title: string; level: number }[] {
  const headings = [...root.querySelectorAll("h1, h2, h3")];
  const ids = headingIdsForTitles(headings.map((heading) => heading.textContent ?? ""));
  return headings.map((heading, index) => {
    const id = ids[index] ?? `heading-${index + 1}`;
    heading.id = id;
    return { id, title: heading.textContent ?? "", level: Number(heading.tagName.slice(1)) };
  });
}

function fillToc(doc: Document, root: Element, entries: { id: string; title: string; level: number }[], label?: string): void {
  for (const macro of Array.from(root.querySelectorAll("[data-toc-macro]"))) {
    macro.replaceChildren();
    if (label) {
      const title = doc.createElement("p");
      title.className = "wiki-toc-title";
      title.textContent = label;
      macro.append(title);
    }
    const list = doc.createElement("ul");
    for (const entry of entries) {
      const item = doc.createElement("li");
      item.setAttribute("data-level", String(entry.level));
      const link = doc.createElement("a");
      link.setAttribute("href", `#${entry.id}`);
      link.textContent = entry.title;
      item.append(link);
      list.append(item);
    }
    macro.append(list);
  }
}

function fillChildPages(doc: Document, root: Element, children: { id: string; title: string; href: string }[], label?: string): void {
  for (const macro of Array.from(root.querySelectorAll("[data-child-pages-macro]"))) {
    macro.replaceChildren();
    if (label) {
      const title = doc.createElement("p");
      title.className = "wiki-child-pages-title";
      title.textContent = label;
      macro.append(title);
    }
    const list = doc.createElement("ul");
    for (const child of children) {
      const item = doc.createElement("li");
      const link = doc.createElement("a");
      link.setAttribute("href", child.href);
      link.textContent = child.title;
      item.append(link);
      list.append(item);
    }
    macro.append(list);
  }
}

/**
 * Sanitized HTML for a page's stored TipTap JSON ("" when there is no content).
 * Page links, the table of contents and child pages are filled from the
 * batched data in `options`; without it they render as neutral empty blocks.
 */
export function renderWikiHtml(contentJson: Record<string, unknown> | null, options: WikiRenderOptions = {}): string {
  if (!contentJson) return "";
  const doc = ensureDom().window.document;
  const container = doc.createElement("div");
  container.innerHTML = generateHTML(contentJson as JSONContent, contentExtensions);

  const { pageLinks, tocLabel, childPagesLabel, childPages } = options;
  if (pageLinks && pageLinks.size > 0) {
    for (const anchor of Array.from(container.querySelectorAll("[data-page-link]"))) {
      const pageId = anchor.getAttribute("data-page-id") ?? "";
      const resolved = PAGE_LINK_ID.test(pageId) ? pageLinks.get(pageId) : undefined;
      anchor.textContent = resolved?.label ?? "";
      anchor.setAttribute("data-state", resolved?.state ?? "missing");
      if (resolved?.href) anchor.setAttribute("href", resolved.href);
    }
  }

  // Heading ids come from the rendered text, exactly like the client outline does after hydration.
  const headings = assignHeadingIds(container);
  fillToc(doc, container, headings, tocLabel);
  if (childPages) fillChildPages(doc, container, childPages, childPagesLabel);

  return sanitizeHtml(container.innerHTML);
}
