"use client";

import Link from "next/link";
import type * as React from "react";

type ProjectChatTextProps = {
  text: string;
  projectKey?: string | null;
  workspaceSlug?: string | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Inline markdown the assistant actually emits: **bold**, `code`, and this project's ticket keys as links. */
function renderInline(
  text: string,
  opts: { projectKey?: string | null; workspaceSlug?: string | null },
  keyPrefix: string,
): React.ReactNode[] {
  const ticket = opts.projectKey && opts.workspaceSlug ? `|(${escapeRegExp(opts.projectKey)}-\\d+)` : "";
  const pattern = new RegExp(`(\\*\\*[^*]+\\*\\*)|(\`[^\`]+\`)${ticket}`, "g");
  const nodes: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const key = `${keyPrefix}-${index}`;
    const [whole, boldPart, codePart, ticketPart] = match;
    if (boldPart) {
      nodes.push(<strong key={key}>{renderInline(boldPart.slice(2, -2), opts, `${key}-b`)}</strong>);
    } else if (codePart) {
      nodes.push(
        <code key={key} className="rounded-md bg-muted px-1 py-0.5 font-mono text-xs">
          {codePart.slice(1, -1)}
        </code>,
      );
    } else if (ticketPart && opts.workspaceSlug) {
      nodes.push(
        <Link
          key={key}
          href={`/w/${opts.workspaceSlug}/tickets/${ticketPart}`}
          className="font-mono text-xs text-primary-strong underline underline-offset-2 hover:text-primary"
        >
          {ticketPart}
        </Link>,
      );
    } else {
      nodes.push(whole);
    }
    last = index + whole.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,4}\s+(.*)$/;

/**
 * Readable rendering for assistant answers: paragraphs, lists, headings and
 * code blocks, with ticket keys linked. Deliberately not full markdown and
 * never HTML, so model output cannot inject markup. Partial markdown while
 * streaming (an unclosed fence or bold) renders as-is and firms up.
 */
export function ProjectChatText({ text, projectKey, workspaceSlug }: ProjectChatTextProps) {
  const opts = { projectKey, workspaceSlug };
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const joined = paragraph.join(" ");
    const key = `p-${blocks.length}`;
    blocks.push(<p key={key}>{renderInline(joined, opts, key)}</p>);
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      flushParagraph();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        code.push(lines[i] ?? "");
        i += 1;
      }
      const key = `code-${blocks.length}`;
      blocks.push(
        <pre key={key} className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
          {code.join("\n")}
        </pre>,
      );
      continue;
    }
    if (trimmed === "") {
      flushParagraph();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      const key = `h-${blocks.length}`;
      blocks.push(
        <p key={key} className="font-semibold">
          {renderInline(heading[1] ?? "", opts, key)}
        </p>,
      );
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      flushParagraph();
      blocks.push(<hr key={`hr-${blocks.length}`} className="border-border" />);
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      flushParagraph();
      const ordered = NUMBERED.test(line);
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i] ?? "";
        const item = (ordered ? NUMBERED : BULLET).exec(current);
        if (!item) break;
        items.push(item[1] ?? "");
        i += 1;
      }
      i -= 1;
      const key = `${ordered ? "ol" : "ul"}-${blocks.length}`;
      const seen = new Map<string, number>();
      const list = items.map((item) => {
        const occurrence = seen.get(item) ?? 0;
        seen.set(item, occurrence + 1);
        const itemKey = `${key}-${occurrence}-${item.slice(0, 40)}`;
        return <li key={itemKey}>{renderInline(item, opts, itemKey)}</li>;
      });
      blocks.push(
        ordered ? (
          <ol key={key} className="list-decimal space-y-1 pl-5">
            {list}
          </ol>
        ) : (
          <ul key={key} className="list-disc space-y-1 pl-5">
            {list}
          </ul>
        ),
      );
      continue;
    }
    if (trimmed.startsWith(">")) {
      flushParagraph();
      const quoted: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoted.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      i -= 1;
      const key = `q-${blocks.length}`;
      blocks.push(
        <blockquote key={key} className="border-l-2 border-border-strong pl-3 text-muted-foreground">
          {renderInline(quoted.join(" "), opts, key)}
        </blockquote>,
      );
      continue;
    }
    paragraph.push(trimmed);
  }
  flushParagraph();

  return <div className="space-y-2 break-words">{blocks}</div>;
}
