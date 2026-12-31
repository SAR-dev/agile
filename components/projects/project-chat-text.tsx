"use client";

import { common, createLowlight } from "lowlight";
import { Download } from "lucide-react";
import { Marked, type Token, type Tokens } from "marked";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { codeFileName, saveTextFile, tableToCsv } from "@/lib/ai/reply-downloads";
import { cn } from "@/lib/utils";

const lowlight = createLowlight(common);

const markdown = new Marked({ gfm: true, breaks: true });
markdown.use({
  tokenizer: {
    // `~5 to ~10` is not struck through: only a doubled tilde is.
    del(src) {
      return src.startsWith("~~") ? false : undefined;
    },
    // Underscores in names, `2*3*4` and a half-written `**bold*` are not italics.
    emStrong(src, _masked, prevChar) {
      const literal = /^_(?!_)/.test(src) || (/^\*(?!\*)/.test(src) && /[A-Za-z0-9*]/.test(prevChar ?? ""));
      return literal ? undefined : false;
    },
  },
});

/**
 * Two fixes to table rows outside code blocks: GFM splits a row at every `|`, also
 * inside code, and takes a plain line right under a table as one more row.
 */
function prepareTables(text: string): string {
  let fence = false;
  let inRow = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const row = !fence && /^\s*\|/.test(line);
      const ends = inRow && !row && line.trim() !== "";
      inRow = row;
      if (row) return line.replace(/`[^`]*`/g, (code) => code.replace(/(?<!\\)\|/g, "\\|"));
      return ends ? `\n${line}` : line;
    })
    .join("\n");
}

type Options = { projectKey?: string | null; workspaceSlug?: string | null };

const LINK_CLASS = "text-primary-strong underline underline-offset-2 hover:text-primary";
const HEADINGS = [
  ["h3", "pt-2 text-lg font-semibold"],
  ["h4", "pt-1 text-base font-semibold"],
  ["h5", "text-sm font-semibold"],
] as const;

/** Ticket keys as links. A key inside a longer word is left alone; Japanese text beside one is fine. */
function withTickets(text: string, { projectKey, workspaceSlug }: Options, prefix: string): React.ReactNode {
  if (!projectKey || !workspaceSlug) return text;
  const escaped = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(?<![A-Za-z0-9_-])(${escaped}-\\d+)(?![A-Za-z0-9_])`));
  return parts.map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of one string never reorder
      <Link key={`${prefix}-t${i}-${part}`} href={`/w/${workspaceSlug}/tickets/${part}`} className={cn("font-mono text-xs", LINK_CLASS)}>
        {part}
      </Link>
    ),
  );
}

/** CommonMark skips `**「x」**です`, which is normal Japanese, so leftover pairs are made bold here. */
function withBold(text: string, opts: Options, prefix: string): React.ReactNode {
  return text.split(/\*\*([^*\n]+)\*\*/).map((part, i) => {
    const key = `${prefix}-s${i}`;
    return i % 2 === 0 ? (
      <React.Fragment key={key}>{withTickets(part, opts, key)}</React.Fragment>
    ) : (
      <strong key={key}>{withTickets(part, opts, key)}</strong>
    );
  });
}

function inline(tokens: Token[], opts: Options, prefix: string): React.ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${prefix}-${index}`;
    switch (token.type) {
      case "strong":
        return <strong key={key}>{inline(token.tokens ?? [], opts, key)}</strong>;
      case "em":
        return <em key={key}>{inline(token.tokens ?? [], opts, key)}</em>;
      case "del":
        return <del key={key}>{inline(token.tokens ?? [], opts, key)}</del>;
      case "br":
        return <br key={key} />;
      case "codespan":
        return (
          <code key={key} className="rounded-md bg-muted px-1 py-0.5 font-mono text-xs">
            {token.text}
          </code>
        );
      case "link":
        return link(token as Tokens.Link, opts, key);
      case "escape":
        return <React.Fragment key={key}>{token.text}</React.Fragment>;
      case "text":
        return (
          <React.Fragment key={key}>{token.tokens ? inline(token.tokens, opts, key) : withBold(token.text, opts, key)}</React.Fragment>
        );
      // HTML and images are shown as written, never rendered.
      default:
        return <React.Fragment key={key}>{token.raw}</React.Fragment>;
    }
  });
}

/** Only http(s) is linked; anything else stays as written. */
function link(token: Tokens.Link, opts: Options, key: string): React.ReactNode {
  if (!/^https?:\/\//i.test(token.href)) return <React.Fragment key={key}>{token.raw}</React.Fragment>;
  const bare = !token.raw.startsWith("[");
  // A bare address stops where Japanese text starts.
  const url = bare ? (/^[\x21-\x7e]+/.exec(token.raw.replace(/^</, "").replace(/>$/, ""))?.[0] ?? token.href) : token.href;
  const rest = bare && !token.raw.startsWith("<") ? token.raw.slice(url.length) : "";
  return (
    <React.Fragment key={key}>
      <a
        href={bare && !/^https?:/i.test(url) ? token.href : url}
        title={url}
        target="_blank"
        rel="noopener noreferrer"
        className={LINK_CLASS}
      >
        {/* No ticket links in here: a link cannot sit inside another. */}
        {bare ? url : inline(token.tokens, {}, key)}
      </a>
      {rest}
    </React.Fragment>
  );
}

type Hast = { type: string; value?: string; properties?: { className?: string[] }; children?: Hast[] };

function highlighted(nodes: Hast[], prefix: string): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`;
    return node.type === "element" ? (
      <span key={key} className={node.properties?.className?.join(" ")}>
        {highlighted(node.children ?? [], key)}
      </span>
    ) : (
      node.value
    );
  });
}

function DownloadButton({ label, onClick }: { label: "downloadCode" | "downloadCsv"; onClick: () => void }) {
  const t = useTranslations("projectChat");
  return (
    <button
      type="button"
      aria-label={t(label)}
      title={t(label)}
      onClick={onClick}
      className="flex rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Download className="size-3.5" aria-hidden="true" />
    </button>
  );
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const t = useTranslations("projectChat");
  const tree = language && lowlight.registered(language) ? (lowlight.highlight(language, code).children as Hast[]) : null;
  return (
    <div className="chat-code overflow-hidden rounded-lg border border-border bg-muted">
      <div className="flex items-center gap-1 border-b border-border py-0.5 pr-1 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{language}</span>
        <CopyButton value={code} label={t("copyCode")} copiedLabel={t("copied")} iconOnly variant="ghost" className="[&_svg]:size-3.5" />
        <DownloadButton label="downloadCode" onClick={() => saveTextFile(codeFileName(language), `${code}\n`)} />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs">{tree ? highlighted(tree, "hl") : code}</pre>
    </div>
  );
}

function Table({ token, opts }: { token: Tokens.Table; opts: Options }) {
  // The source of each cell, for the CSV file.
  const rows = [token.header, ...token.rows].map((row) => row.map((cell) => cell.text));
  const header = token.header.map((cell, column) => ({ cell, id: `h${column}`, column }));
  return (
    <div>
      <div className="flex justify-end">
        {/* The mark at the start tells Excel the file is UTF-8. */}
        <DownloadButton label="downloadCsv" onClick={() => saveTextFile("table.csv", `\uFEFF${tableToCsv(rows)}`, "text/csv")} />
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-left text-xs">
          <thead className="bg-muted">
            <tr>
              {header.map(({ cell, id }) => (
                <th key={id} className="border border-border px-2 py-1 font-semibold">
                  {inline(cell.tokens, opts, id)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {token.rows.map((cells, row) => {
              const rowKey = `r${row}`;
              return (
                <tr key={rowKey}>
                  {header.map(({ column, id }) => (
                    <td key={id} className="min-w-24 border border-border px-2 py-1 align-top">
                      {inline(cells[column]?.tokens ?? [], opts, `${rowKey}-${id}`)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function blocks(tokens: Token[], opts: Options, prefix: string): React.ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${prefix}-${index}`;
    switch (token.type) {
      case "space":
      case "def":
        return null;
      case "paragraph":
        return <p key={key}>{inline(token.tokens ?? [], opts, key)}</p>;
      case "heading": {
        const [Tag, className] = HEADINGS[Math.min(token.depth, 3) - 1] ?? HEADINGS[2];
        return (
          <Tag key={key} className={className}>
            {inline(token.tokens ?? [], opts, key)}
          </Tag>
        );
      }
      case "code":
        return <CodeBlock key={key} code={token.text} language={token.lang?.split(/\s/)[0] ?? ""} />;
      case "table":
        return <Table key={key} token={token as Tokens.Table} opts={opts} />;
      case "hr":
        return <hr key={key} className="border-border" />;
      case "blockquote":
        return (
          <blockquote key={key} className="space-y-2 border-l-2 border-border-strong pl-3 text-muted-foreground">
            {blocks(token.tokens ?? [], opts, key)}
          </blockquote>
        );
      case "list": {
        const list = token as Tokens.List;
        const Tag = list.ordered ? "ol" : "ul";
        return (
          <Tag
            key={key}
            start={list.ordered ? Number(list.start) : undefined}
            className={cn("space-y-1 pl-5", list.ordered ? "list-decimal" : "list-disc")}
          >
            {list.items.map((item, i) => {
              const itemKey = `${key}-${i}`;
              return (
                <li key={itemKey} className="space-y-1">
                  {item.task ? <input type="checkbox" checked={item.checked} readOnly disabled className="mr-1" /> : null}
                  {blocks(
                    item.tokens.filter((child) => child.type !== "checkbox"),
                    opts,
                    itemKey,
                  )}
                </li>
              );
            })}
          </Tag>
        );
      }
      case "text":
        return <React.Fragment key={key}>{inline([token], opts, key)}</React.Fragment>;
      default:
        return <p key={key}>{token.raw}</p>;
    }
  });
}

/**
 * Markdown for assistant answers, built as React elements from the parsed tokens
 * and never as HTML, so model output cannot inject markup.
 */
export function ProjectChatText({ text, projectKey, workspaceSlug }: Options & { text: string }) {
  return <div className="space-y-2 break-words">{blocks(markdown.lexer(prepareTables(text)), { projectKey, workspaceSlug }, "b")}</div>;
}
