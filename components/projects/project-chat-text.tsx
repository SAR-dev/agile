"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { codeFileName, saveTextFile, tableToCsv } from "@/lib/ai/reply-downloads";

function DownloadButton({ label, onClick }: { label: "downloadCode" | "downloadCsv"; onClick: () => void }) {
  const t = useTranslations("projectChat");
  return (
    <button
      type="button"
      aria-label={t(label)}
      title={t(label)}
      onClick={onClick}
      className="ml-auto flex rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Download className="size-3.5" aria-hidden="true" />
    </button>
  );
}

type ProjectChatTextProps = {
  text: string;
  projectKey?: string | null;
  workspaceSlug?: string | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `[text](url)`, not an image. Only http(s) matches, so any other scheme stays plain text. One level of `()` in the URL. */
const LINK = String.raw`(?<!!)\[[^\[\]]+\]\([Hh][Tt][Tt][Pp][Ss]?://(?:[^\s()]|\([^\s()]*\))+\)`;
/**
 * `*text*`. No space just inside the markers, and no ASCII letter or digit just outside, so `2*3*4` is left
 * alone while Japanese text, which has no spaces, still works. Code spans inside are kept whole.
 */
const ITALIC = String.raw`(?<![A-Za-z0-9_*])\*(?![\s*])(?:\x60[^\x60]*\x60|[^*\x60])*(?<![\s*])\*(?![A-Za-z0-9_*])`;

const LINK_CLASS = "text-primary-strong underline underline-offset-2 hover:text-primary";

/** Inline markdown the assistant actually emits: **bold**, *italics*, `code`, web links, and this project's ticket keys. */
function renderInline(
  text: string,
  opts: { projectKey?: string | null; workspaceSlug?: string | null },
  keyPrefix: string,
): React.ReactNode[] {
  const ticket = opts.projectKey && opts.workspaceSlug ? `|(${escapeRegExp(opts.projectKey)}-\\d+)` : "";
  const pattern = new RegExp(`(\\*\\*[^*]+\\*\\*)|(\`[^\`]+\`)|(${LINK})|(${ITALIC})${ticket}`, "g");
  const nodes: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const key = `${keyPrefix}-${index}`;
    const [whole, boldPart, codePart, linkPart, italicPart, ticketPart] = match;
    if (boldPart) {
      nodes.push(<strong key={key}>{renderInline(boldPart.slice(2, -2), opts, `${key}-b`)}</strong>);
    } else if (codePart) {
      nodes.push(
        <code key={key} className="rounded-md bg-muted px-1 py-0.5 font-mono text-xs">
          {codePart.slice(1, -1)}
        </code>,
      );
    } else if (linkPart) {
      const split = linkPart.indexOf("](");
      const url = linkPart.slice(split + 2, -1);
      nodes.push(
        <a key={key} href={url} title={url} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {/* No ticket links in here: a link cannot sit inside another. */}
          {renderInline(linkPart.slice(1, split), {}, `${key}-l`)}
        </a>,
      );
    } else if (italicPart) {
      nodes.push(<em key={key}>{renderInline(italicPart.slice(1, -1), opts, `${key}-i`)}</em>);
    } else if (ticketPart && opts.workspaceSlug) {
      nodes.push(
        <Link key={key} href={`/w/${opts.workspaceSlug}/tickets/${ticketPart}`} className={`font-mono text-xs ${LINK_CLASS}`}>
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

/** Cells of a table row, or null when the line has no column divider. A `|` in code or written `\|` is text. */
function tableCells(line: string): string[] | null {
  const row = line.trim();
  const cells = [""];
  let inCode = false;
  for (let i = 0; i < row.length; i += 1) {
    let char = row[i] ?? "";
    if (char === "\\" && row[i + 1] === "|") {
      i += 1;
      char = "|";
    } else if (char === "|" && !inCode) {
      cells.push("");
      continue;
    } else if (char === "`") {
      inCode = !inCode;
    }
    cells[cells.length - 1] += char;
  }
  if (cells.length === 1) return null;
  // The outer pipes are optional.
  if (row.startsWith("|")) cells.shift();
  if (row.endsWith("|") && cells.at(-1) === "") cells.pop();
  return cells.map((cell) => cell.trim());
}

/** The header cells, when `line` and the separator under it start a table. */
function tableHeader(line: string, next: string): string[] | null {
  const header = tableCells(line);
  const separator = header && tableCells(next);
  if (!separator || separator.length !== header.length) return null;
  return separator.every((cell) => /^:?-+:?$/.test(cell)) ? header : null;
}

/**
 * Readable rendering for assistant answers: paragraphs, lists, headings,
 * tables and code blocks, with ticket keys linked. Deliberately not full markdown and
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
      const language = trimmed.slice(3).split(/\s/)[0] ?? "";
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        code.push(lines[i] ?? "");
        i += 1;
      }
      const key = `code-${blocks.length}`;
      blocks.push(
        <div key={key}>
          <div className="flex">
            <DownloadButton label="downloadCode" onClick={() => saveTextFile(codeFileName(language), `${code.join("\n")}\n`)} />
          </div>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">{code.join("\n")}</pre>
        </div>,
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
    const header = tableHeader(line, lines[i + 1] ?? "");
    if (header) {
      flushParagraph();
      const rows: string[][] = [];
      for (i += 2; i < lines.length; i += 1) {
        const cells = tableCells(lines[i] ?? "");
        if (!cells) break;
        rows.push(cells);
      }
      i -= 1;
      const key = `table-${blocks.length}`;
      // Cells are known only by position. Every row gets the header's number of columns.
      const columns = header.map((title, column) => ({ title, column, id: `${key}-${column}` }));
      blocks.push(
        <div key={key}>
          <div className="flex">
            <DownloadButton
              label="downloadCsv"
              // The mark at the start tells Excel the file is UTF-8.
              onClick={() => saveTextFile("table.csv", `\uFEFF${tableToCsv([header, ...rows])}`, "text/csv")}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-xs">
              <thead className="bg-muted">
                <tr>
                  {columns.map(({ title, id }) => (
                    <th key={id} className="border border-border px-2 py-1 font-semibold">
                      {renderInline(title, opts, id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((cells, row) => {
                  const rowKey = `${key}-row-${row}`;
                  return (
                    <tr key={rowKey}>
                      {columns.map(({ column, id }) => (
                        <td key={id} className="min-w-24 border border-border px-2 py-1 align-top">
                          {renderInline(cells[column] ?? "", opts, `${rowKey}-${column}`)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>,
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
