import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { Marked, type Token, type Tokens } from "marked";

/** Text with none of these is pasted as it is. */
const MARKDOWN_SIGNS = [
  /^ {0,3}#{1,6}\s+\S/m,
  /^\s*(?:[-*+]|\d{1,9}[.)])\s+\S/m,
  /^ {0,3}>\s?\S/m,
  /^ {0,3}(?:```|~~~)/m,
  /^ {0,3}\|?\s*:?-{3,}:?\s*\|/m,
  /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/m,
  /\[[^\]\n]+\]\([^)\s]+[^)\n]*\)/,
  /\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`/,
];

export function looksLikeMarkdown(text: string): boolean {
  return MARKDOWN_SIGNS.some((sign) => sign.test(text));
}

// The same rules the server applies on save (`lib/editor/validate-content.ts`):
// converting anything else would leave content that cannot be saved.
const SAFE_HREF = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)[^\\]*$/i;
const ATTACHMENT_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** The checkbox is the list item's first token, or the first one in its paragraph. */
function withoutCheckbox(tokens: Token[]): Token[] {
  return tokens
    .filter((token) => token.type !== "checkbox")
    .map((token) => (token.type === "paragraph" ? { ...token, tokens: withoutCheckbox(token.tokens ?? []) } : token));
}

/** Markdown to HTML limited to what an editor with these node types can hold and save. */
export function markdownToHtml(markdown: string, nodes: Record<string, unknown>): string {
  const marked = new Marked({ gfm: true, breaks: true });
  marked.use({
    renderer: {
      // Raw HTML in the source is shown, never interpreted.
      html: ({ text, block }: Tokens.HTML | Tokens.Tag) => {
        const literal = escapeHtml(text.trimEnd()).replace(/\n/g, "<br>");
        return block ? `<p>${literal}</p>` : literal;
      },
      link({ href, tokens, raw }) {
        return SAFE_HREF.test(href) ? `<a href="${escapeHtml(href)}">${this.parser.parseInline(tokens)}</a>` : escapeHtml(raw);
      },
      // Only attachments can be images; a remote one becomes a link to it.
      image: ({ href, text, raw }) => {
        if (ATTACHMENT_SRC.test(href)) return `<img src="${href}" alt="${escapeHtml(text)}">`;
        return SAFE_HREF.test(href) ? `<a href="${escapeHtml(href)}">${escapeHtml(text || href)}</a>` : escapeHtml(raw);
      },
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        return nodes.heading ? `<h${depth}>${inner}</h${depth}>` : `<p><strong>${inner}</strong></p>`;
      },
      hr: () => (nodes.horizontalRule ? "<hr>" : "<p>---</p>"),
      // Without tables, a code block keeps the columns lined up.
      table({ raw }) {
        return nodes.table ? false : `<pre><code>${escapeHtml(raw.trimEnd())}</code></pre>`;
      },
      // Brackets stay as text unless `list` turns the whole list into a task list.
      checkbox: ({ checked }) => `[${checked ? "x" : " "}] `,
      list({ items }) {
        if (!nodes.taskList || !items.every((item) => item.task)) return false;
        const rows = items.map((item) => {
          const body = this.parser.parse(withoutCheckbox(item.tokens));
          const content = body.startsWith("<") ? body : `<p>${body}</p>`;
          return `<li data-type="taskItem" data-checked="${item.checked === true}">${content}</li>`;
        });
        return `<ul data-type="taskList">${rows.join("")}</ul>`;
      },
    },
  });
  return marked.parse(markdown, { async: false }) as string;
}

/** The Markdown to convert, or null to leave the paste to the editor's usual handling. */
function markdownFromClipboard(view: EditorView, data: DataTransfer | null): string | null {
  if (!data || !view.editable) return null;
  // Ctrl/Cmd+Shift+V asks for the text exactly as copied.
  if ((view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey) return null;
  const { $from } = view.state.selection;
  if ($from.parent.type.spec.code || $from.marks().some((mark) => mark.type.spec.code)) return null;

  const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
  // VS Code says which language was copied: only Markdown files are converted.
  const vscode = data.getData("vscode-editor-data");
  if (vscode) {
    try {
      return (JSON.parse(vscode) as { mode?: string }).mode === "markdown" ? text : null;
    } catch {
      return null;
    }
  }
  // Rich clipboard content already carries its formatting.
  if (data.getData("text/html")) return null;
  return looksLikeMarkdown(text) ? text : null;
}

/** Pasting Markdown source inserts formatted content instead of the literal characters. */
export const MarkdownPaste = Extension.create({
  name: "markdownPaste",
  // Ahead of the code block handler, which would wrap a Markdown file from VS Code in a code block.
  priority: 1100,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const markdown = markdownFromClipboard(view, event.clipboardData);
            if (markdown === null) return false;
            // Comes back through this handler with no clipboard data, so it is not converted twice.
            return view.pasteHTML(markdownToHtml(markdown, view.state.schema.nodes));
          },
        },
      }),
    ];
  },
});
