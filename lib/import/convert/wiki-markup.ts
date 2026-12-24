/**
 * Jira wiki markup (Server/Data Center rich text) → HTML.
 *
 * A pragmatic subset used by real Jira content: headings, lists, tables,
 * block macros (code, noformat, quote, panels), paragraphs and the common
 * inline marks and links. Anything unsupported becomes a visible placeholder
 * with a warning instead of disappearing.
 */
import { escapeAttribute, escapeHtml } from "./html";

export type WikiWarning = { code: string; message: string };

type Item = { depth: number; ordered: boolean; text: string };

const INLINE_MACRO = /\{color(?::[^}]*)?\}|\{anchor(?::[^}]*)?\}/g;

export function wikiMarkupToHtml(input: string): { html: string; warnings: WikiWarning[] } {
  const warnings: WikiWarning[] = [];
  const seen = new Set<string>();
  const warn = (code: string, message: string) => {
    const id = `${code}:${message}`;
    if (seen.has(id)) return;
    seen.add(id);
    warnings.push({ code, message });
  };

  const inline = (source: string): string => {
    const tokens: string[] = [];
    // Private-use placeholders keep generated HTML out of the later regexes.
    const keep = (html: string) => `\uE000${tokens.push(html) - 1}\uE001`;
    let text = source;

    text = text.replace(INLINE_MACRO, "");
    // Escaped characters stay literal.
    text = text.replace(/\\(.)/g, (_match, char: string) => keep(escapeHtml(char)));
    text = text.replace(/!([^!\s|]+)(?:\|[^!]*)?!/g, (_match, name: string) =>
      keep(`<img data-jira-attachment="${escapeAttribute(name)}" alt="${escapeAttribute(name)}">`),
    );
    text = text.replace(/\[([^\]|]+)\|([^\]]+)\]/g, (_match, label: string, url: string) =>
      keep(`<a href="${escapeAttribute(url.trim())}">${escapeHtml(label)}</a>`),
    );
    text = text.replace(/\[([A-Z][A-Z0-9]*-\d+)\]/g, (_match, key: string) => keep(`<a href="/tickets/${key}">${key}</a>`));
    text = text.replace(/\[([^\]]+)\]/g, (_match, url: string) => keep(`<a href="${escapeAttribute(url)}">${escapeHtml(url)}</a>`));
    text = text.replace(/\{\{([^}]+)\}\}/g, (_match, code: string) => keep(`<code>${escapeHtml(code)}</code>`));
    text = text.replace(
      /(^|[^\w*])\*([^*\n]+)\*/g,
      (_match, pre: string, body: string) => pre + keep(`<strong>${escapeHtml(body)}</strong>`),
    );
    text = text.replace(/(^|[^\w_])_([^_\n]+)_/g, (_match, pre: string, body: string) => pre + keep(`<em>${escapeHtml(body)}</em>`));
    text = text.replace(/(^|[^\w-])-([^-\n]+)-/g, (_match, pre: string, body: string) => pre + keep(`<s>${escapeHtml(body)}</s>`));
    text = text.replace(/(^|[^\w+])\+([^+\n]+)\+/g, (_match, pre: string, body: string) => pre + keep(`<u>${escapeHtml(body)}</u>`));
    text = text.replace(/\\\\/g, () => keep("<br>"));

    text = escapeHtml(text);
    // Bare ticket keys become links, which is what Jira renders and what our
    // ticket-ref extractor understands.
    text = text.replace(/\b([A-Z][A-Z0-9]*-\d+)\b/g, (key) => `<a href="/tickets/${key}">${key}</a>`);
    return text.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => tokens[Number(index)] ?? "");
  };

  const paragraph = (lines: string[]): string => (lines.length ? `<p>${lines.map(inline).join("<br>")}</p>` : "");

  const renderList = (items: Item[]): string => {
    let html = "";
    const stack: boolean[] = []; // ordered flag per open list
    let liOpen = false;
    const closeLi = () => {
      if (liOpen) html += "</li>";
      liOpen = false;
    };
    for (const item of items) {
      const depth = Math.max(1, item.depth);
      while (stack.length > depth) {
        closeLi();
        html += `</${stack.pop() ? "ol" : "ul"}>`;
      }
      if (stack.length === depth) {
        closeLi();
        if (stack[depth - 1] !== item.ordered) {
          html += `</${stack.pop() ? "ol" : "ul"}>`;
        }
      }
      while (stack.length < depth) {
        html += `<${item.ordered ? "ol" : "ul"}>`;
        stack.push(item.ordered);
      }
      html += `<li>${inline(item.text)}`;
      liOpen = true;
    }
    while (stack.length) {
      closeLi();
      html += `</${stack.pop() ? "ol" : "ul"}>`;
    }
    return html;
  };

  const renderTable = (rows: string[]): string => {
    const cells = (line: string, header: boolean) => {
      const trimmed = line.trim();
      const parts = header
        ? trimmed.replace(/^\|\|/, "").replace(/\|\|$/, "").split("||")
        : trimmed.replace(/^\|/, "").replace(/\|$/, "").split("|");
      return parts.map((cell) => (header ? `<th>${inline(cell.trim())}</th>` : `<td>${inline(cell.trim())}</td>`)).join("");
    };
    return `<table>${rows
      .map((line) => {
        const header = line.trimStart().startsWith("||");
        return `<tr>${cells(line, header)}</tr>`;
      })
      .join("")}</table>`;
  };

  const lines = input.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = /^h([1-6])\.\s*(.*)$/.exec(line);
    if (heading) {
      blocks.push(`<h${heading[1]}>${inline(heading[2] ?? "")}</h${heading[1]}>`);
      index += 1;
      continue;
    }

    if (/^-{4,}$/.test(line.trim())) {
      blocks.push("<hr>");
      index += 1;
      continue;
    }

    const macro = /^\{([a-zA-Z][\w-]*)(?::([^}]*))?\}$/.exec(line.trim());
    if (macro) {
      const name = (macro[1] ?? "").toLowerCase();
      const params = macro[2] ?? "";
      const body: string[] = [];
      index += 1;
      while (index < lines.length && (lines[index] ?? "").trim() !== `{${name}}`) {
        body.push(lines[index] ?? "");
        index += 1;
      }
      index += 1; // closing macro line
      const text = body.join("\n");
      if (name === "code" || name === "noformat") {
        const language = /language=([\w-]+)/.exec(params)?.[1] ?? "";
        blocks.push(`<pre><code${language ? ` class="language-${escapeAttribute(language)}"` : ""}>${escapeHtml(text)}</code></pre>`);
      } else if (name === "quote") {
        blocks.push(
          `<blockquote>${text
            .split("\n\n")
            .map((part) => `<p>${inline(part)}</p>`)
            .join("")}</blockquote>`,
        );
      } else if (["panel", "info", "note", "tip", "warning"].includes(name)) {
        const kind =
          ({ panel: "info", info: "info", note: "note", tip: "success", warning: "warning" } as Record<string, string>)[name] ?? "info";
        const title = /title=([^|}]+)/.exec(params)?.[1];
        blocks.push(
          `<div data-panel="${kind}" class="wiki-panel">${title ? `<p><strong>${escapeHtml(title)}</strong></p>` : ""}<p>${inline(text)}</p></div>`,
        );
      } else if (name === "color") {
        blocks.push(`<p>${inline(text)}</p>`);
      } else {
        warn("macro.unknown", `Unknown Jira macro "${name}" became a placeholder`);
        blocks.push(`<p>[macro: ${escapeHtml(name)}]</p>`);
      }
      continue;
    }

    if (/^bq\./.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length && /^bq\./.test(lines[index] ?? "")) {
        quoted.push((lines[index] ?? "").replace(/^bq\.\s?/, ""));
        index += 1;
      }
      blocks.push(`<blockquote><p>${quoted.map(inline).join("<br>")}</p></blockquote>`);
      continue;
    }

    if (/^[|]/.test(line.trim())) {
      const rows: string[] = [];
      while (index < lines.length && /^[|]/.test((lines[index] ?? "").trim())) {
        rows.push((lines[index] ?? "").trim());
        index += 1;
      }
      blocks.push(renderTable(rows));
      continue;
    }

    if (/^[*#]+\s/.test(line)) {
      const items: Item[] = [];
      while (index < lines.length && /^[*#]+\s/.test(lines[index] ?? "")) {
        const match = /^([*#]+)\s+(.*)$/.exec(lines[index] ?? "");
        if (!match) break;
        items.push({ depth: (match[1] ?? "").length, ordered: (match[1] ?? "").startsWith("#"), text: match[2] ?? "" });
        index += 1;
      }
      blocks.push(renderList(items));
      continue;
    }

    const plain: string[] = [];
    while (
      index < lines.length &&
      (lines[index] ?? "").trim() &&
      !/^(h[1-6]\.|\{|\||[*#]+\s|bq\.|-{4,})/.test((lines[index] ?? "").trim())
    ) {
      plain.push(lines[index] ?? "");
      index += 1;
    }
    if (plain.length === 0) {
      plain.push(lines[index] ?? "");
      index += 1;
    }
    blocks.push(paragraph(plain));
  }

  return { html: blocks.join(""), warnings };
}
