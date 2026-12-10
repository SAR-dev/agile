/**
 * Confluence storage format → HTML.
 *
 * Storage is XHTML with `ac:` (Confluence elements) and `ri:` (resource
 * identifiers) namespaces. This translates the constructs that map onto our
 * editor and keeps everything else as text with a warning, then hands the
 * result to `htmlToTiptap`.
 */
import { escapeAttribute, escapeHtml, type HtmlElement, type HtmlNode, parseHtml, textContent } from "./html";

export type StorageWarning = { code: string; message: string };

const DYNAMIC_MACROS = new Set(["toc", "children", "include", "excerpt-include", "excerpt", "anchor", "attachments", "recently-updated"]);
const PANEL_MACRO_KINDS: Record<string, string> = { info: "info", note: "note", tip: "success", warning: "warning", panel: "info" };

export function storageToHtml(input: string): { html: string; warnings: StorageWarning[] } {
  const root = parseHtml(input);
  const warnings: StorageWarning[] = [];
  const seen = new Set<string>();
  const warn = (code: string, message: string) => {
    const id = `${code}:${message}`;
    if (seen.has(id)) return;
    seen.add(id);
    warnings.push({ code, message });
  };

  const child = (node: HtmlElement, tag: string): HtmlElement | undefined =>
    node.children.find((item): item is HtmlElement => item.type === "element" && item.tag === tag);
  const descendants = (node: HtmlElement, tag: string): HtmlElement[] =>
    node.children.flatMap((item) => (item.type === "element" ? [...(item.tag === tag ? [item] : []), ...descendants(item, tag)] : []));
  const parameter = (node: HtmlElement, name: string): HtmlElement | undefined =>
    node.children.find(
      (item): item is HtmlElement => item.type === "element" && item.tag === "ac:parameter" && item.attrs["ac:name"] === name,
    );

  const render = (nodes: HtmlNode[]): string =>
    nodes
      .map((node) => {
        if (node.type === "text") return escapeHtml(node.text);
        const { tag, attrs, children } = node;
        switch (tag) {
          case "ac:image": {
            const attachment = descendants(node, "ri:attachment")[0];
            if (attachment?.attrs["ri:filename"]) {
              const filename = attachment.attrs["ri:filename"];
              return `<img data-confluence-attachment="${escapeAttribute(filename)}" alt="${escapeAttribute(filename)}">`;
            }
            warn("storage.image", "An image without a resolvable attachment was dropped");
            return "";
          }
          case "ac:link": {
            const page = child(node, "ri:page");
            const user = child(node, "ri:user");
            const body = child(node, "ac:plain-text-link-body") ?? child(node, "ac:link-body");
            const label = body ? textContent(body) : "";
            if (page) {
              const title = page.attrs["ri:content-title"] ?? "";
              return `<a href="#" data-confluence-page="${escapeAttribute(title)}">${escapeHtml(label || title)}</a>`;
            }
            if (user) {
              const name = user.attrs["ri:username"] ?? user.attrs["ri:account-id"] ?? "unknown";
              return escapeHtml(`@${name}`);
            }
            return escapeHtml(label);
          }
          case "ac:structured-macro": {
            const name = attrs["ac:name"] ?? "";
            const plain = child(node, "ac:plain-text-body");
            const rich = child(node, "ac:rich-text-body");
            if (name === "code") {
              const language = parameter(node, "language") ? textContent(parameter(node, "language") as HtmlElement) : "";
              return `<pre><code${language ? ` class="language-${escapeAttribute(language.trim())}"` : ""}>${escapeHtml(plain ? textContent(plain) : "")}</code></pre>`;
            }
            if (PANEL_MACRO_KINDS[name]) {
              return `<div data-panel="${PANEL_MACRO_KINDS[name]}" class="wiki-panel">${render(rich?.children ?? [])}</div>`;
            }
            if (name === "expand") {
              const title = parameter(node, "title");
              return `<blockquote>${title ? `<p><strong>${escapeHtml(textContent(title))}</strong></p>` : ""}${render(rich?.children ?? [])}</blockquote>`;
            }
            if (name === "jira") {
              const key = parameter(node, "key");
              return key ? escapeHtml(textContent(key)) : "";
            }
            if (DYNAMIC_MACROS.has(name)) {
              warn("macro.dynamic", `Macro "${name}" has no static content and became a placeholder`);
              return `<p>[macro: ${escapeHtml(name)}]</p>`;
            }
            warn("macro.unknown", `Unknown macro "${name}" became a placeholder`);
            return `<p>[macro: ${escapeHtml(name)}]</p>`;
          }
          case "ac:task-list":
            return `<ul data-task-list>${render(children)}</ul>`;
          case "ac:task": {
            const status = child(node, "ac:task-status");
            const body = child(node, "ac:task-body");
            return `<li data-checked="${status && textContent(status).trim() === "complete"}">${render(body?.children ?? [])}</li>`;
          }
          case "ac:emoticon":
            return escapeHtml(attrs["ac:emoji-shortname"] ?? attrs["ac:emoji-fallback"] ?? "");
          case "ac:parameter":
            return "";
          case "ri:attachment":
          case "ri:page":
          case "ri:user":
          case "ri:url":
            return "";
          default:
            if (tag.startsWith("ac:") || tag.startsWith("ri:")) {
              // Structural wrappers (rich-text-body, plain-text-body, layout, …).
              return render(children);
            }
            if (tag === "img") return "";
            {
              const renderedAttrs = Object.entries(attrs)
                .map(([key, value]) => (value === "" ? ` ${key}` : ` ${key}="${escapeAttribute(value)}"`))
                .join("");
              return `<${tag}${renderedAttrs}>${render(children)}</${tag}>`;
            }
        }
      })
      .join("");

  return { html: render(root.children), warnings };
}
