"use client";

import { Fragment, type Key, type ReactNode } from "react";
import { chipStatus } from "@/components/wiki/editor/ticket-node-base";
import { ticketChipKey } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { isPlainObject } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

/** Read-only ticket chip, same markup and classes as the editor and the published wiki page. */
function renderTicketChip(node: EditorJson, key: Key): ReactNode {
  const chipKey = ticketChipKey(node);
  if (!chipKey) return null;
  const attrs = isPlainObject(node.attrs) ? node.attrs : {};
  const title = typeof attrs.title === "string" ? attrs.title : "";
  const [projectKey = "", number = ""] = chipKey.split(/-(?=\d+$)/);
  return (
    <span
      key={key}
      className="ticket-chip"
      data-ticket=""
      data-project-key={projectKey}
      data-number={number}
      data-status={chipStatus(attrs.status)}
    >
      <span className="ticket-chip-key">{chipKey}</span>
      {title ? <span className="ticket-chip-title">{title}</span> : null}
    </span>
  );
}

function isSafeHref(href: string): boolean {
  return SAFE_HREF.test(href) && !href.startsWith("//");
}

/** The safe links of a document, one per address, each with its linked text. */
export function docLinks(doc: unknown): { href: string; text: string }[] {
  const links = new Map<string, string>();
  const walk = (node: unknown) => {
    if (!isPlainObject(node)) return;
    for (const mark of Array.isArray(node.marks) ? node.marks : []) {
      const href = mark?.type === "link" ? mark.attrs?.href : null;
      if (typeof href === "string" && isSafeHref(href)) links.set(href, `${links.get(href) ?? ""}${node.text ?? ""}`);
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(doc);
  return [...links].map(([href, text]) => ({ href, text }));
}

/** Wraps inline content in its marks (innermost first). Links re-check the href defensively. */
function renderInline(node: EditorJson, key: Key, plainLinks: boolean): ReactNode {
  if (node.type === "ticket") return renderTicketChip(node, key);
  let content: ReactNode = node.type === "text" ? node.text : null;
  if (Array.isArray(node.content)) content = node.content.map((child, index) => renderInline(child, index, plainLinks));
  if (node.type === "hardBreak") content = <br />;
  if (node.type === "image") return content; // images are block-level here; inline occurrences render via renderBlock
  const marks = Array.isArray(node.marks) ? node.marks : [];
  for (let i = marks.length - 1; i >= 0; i -= 1) {
    const mark = marks[i];
    if (!mark) continue;
    if (mark.type === "bold") content = <strong>{content}</strong>;
    else if (mark.type === "italic") content = <em>{content}</em>;
    else if (mark.type === "strike") content = <s>{content}</s>;
    else if (mark.type === "code") content = <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">{content}</code>;
    else if (mark.type === "link" && !plainLinks) {
      const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
      content = isSafeHref(href) ? (
        <a href={href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2 hover:text-primary-strong">
          {content}
        </a>
      ) : (
        <span>{content}</span>
      );
    }
  }
  return <Fragment key={key}>{content}</Fragment>;
}

type RenderOptions = { onImageClick?: (src: string, alt: string) => void; plainLinks: boolean };

function renderBlocks(doc: EditorJson, options: RenderOptions): ReactNode[] {
  if (!Array.isArray(doc.content)) return [];
  return doc.content.map((node, index) => renderBlock(node, index, options));
}

function renderBlock(node: EditorJson, key: Key, options: RenderOptions): ReactNode {
  const { onImageClick, plainLinks } = options;
  switch (node.type) {
    case "paragraph":
      return (
        <p key={key} className="mt-1.5 first:mt-0">
          {Array.isArray(node.content) ? node.content.map((child, i) => renderInline(child, i, plainLinks)) : null}
        </p>
      );
    case "blockquote":
      return (
        <blockquote key={key} className="mt-1.5 border-l-2 border-border pl-3 text-muted-foreground first:mt-0">
          {renderBlocks(node, options)}
        </blockquote>
      );
    case "codeBlock": {
      const text = Array.isArray(node.content) ? node.content.map((child) => child.text ?? "").join("") : "";
      return (
        <pre key={key} className="mt-1.5 overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs first:mt-0">
          {text}
        </pre>
      );
    }
    case "bulletList":
      return (
        <ul key={key} className="mt-1.5 list-disc pl-5 first:mt-0">
          {renderBlocks(node, options)}
        </ul>
      );
    case "orderedList": {
      const start = typeof node.attrs?.start === "number" ? node.attrs.start : undefined;
      return (
        <ol key={key} start={start} className="mt-1.5 list-decimal pl-5 first:mt-0">
          {renderBlocks(node, options)}
        </ol>
      );
    }
    case "listItem":
      return (
        <li key={key} className="[&>p]:mt-0">
          {renderBlocks(node, options)}
        </li>
      );
    case "image": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      if (!src) return null;
      const img = (
        // biome-ignore lint/performance/noImgElement: signed attachment URL rendered inline in a comment
        <img src={src} alt={alt} className="max-h-96 w-auto max-w-full rounded-md border border-border object-contain" loading="lazy" />
      );
      return (
        <span key={key} className="mt-1.5 block first:mt-0">
          {onImageClick ? (
            <button
              type="button"
              aria-label={alt || src}
              className="cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              onClick={() => onImageClick(src, alt)}
            >
              {img}
            </button>
          ) : (
            img
          )}
        </span>
      );
    }
    default: {
      // Unknown or unsupported blocks degrade to their text content.
      const text = Array.isArray(node.content) ? node.content.map((child) => child.text ?? "").join(" ") : (node.text ?? "");
      return text ? (
        <p key={key} className="mt-1.5 whitespace-pre-wrap first:mt-0">
          {text}
        </p>
      ) : null;
    }
  }
}

/**
 * Renders a comment's rich document with a small static renderer (no TipTap
 * instance per comment). Falls back to plain text when there is no document
 * (pre-rich comments), and degrades unknown nodes to their text.
 */
export function CommentBody({
  doc,
  text,
  className,
  onImageClick,
  plainLinks = false,
}: {
  doc?: EditorJson | Record<string, unknown> | null;
  text: string;
  className?: string;
  /** Inline image clicked (src is the attachment download path). */
  onImageClick?: (src: string, alt: string) => void;
  /** Show linked text as ordinary text; the caller offers the links itself. */
  plainLinks?: boolean;
}) {
  const hasDoc = isPlainObject(doc) && doc.type === "doc" && Array.isArray(doc.content) && doc.content.length > 0;
  if (!hasDoc) {
    return <p className={cn("text-sm break-words whitespace-pre-wrap", className)}>{text}</p>;
  }
  return <div className={cn("text-sm break-words", className)}>{renderBlocks(doc as EditorJson, { onImageClick, plainLinks })}</div>;
}
