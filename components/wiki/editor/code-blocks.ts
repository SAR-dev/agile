import { common, createLowlight } from "lowlight";

export const lowlight = createLowlight(common);
export const CODE_LANGUAGES = ["plaintext", "mermaid", ...lowlight.listLanguages().filter((l) => l !== "plaintext")].filter(
  (l, i, all) => all.indexOf(l) === i,
);
lowlight.register("mermaid", () => ({ contains: [] }));

let diagramCount = 0;

/** Renders Mermaid source to SVG. Loaded on demand; strict mode sanitizes labels and disables click handlers. */
export async function renderMermaid(source: string): Promise<string> {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral" });
  await mermaid.parse(source);
  diagramCount += 1;
  return (await mermaid.render(`mermaid-${diagramCount}`, source)).svg;
}

type HastNode = { type: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };

function toDom(node: HastNode): Node {
  if (node.type === "text") return document.createTextNode(node.value ?? "");
  const span = document.createElement("span");
  if (Array.isArray(node.properties?.className)) span.className = node.properties.className.join(" ");
  span.append(...(node.children ?? []).map(toDom));
  return span;
}

/** Highlights code, adds copy buttons and draws Mermaid blocks in already sanitized, read-only HTML. */
export function decorateCodeBlocks(root: HTMLElement, labels: { copy: string; invalid: string; onCopyError: () => void }): void {
  for (const code of root.querySelectorAll<HTMLElement>("pre > code")) {
    const pre = code.parentElement as HTMLElement;
    if (pre.dataset.decorated) continue;
    pre.dataset.decorated = "true";
    const source = code.textContent ?? "";
    const language = /language-([\w+#-]+)/.exec(code.className)?.[1];

    const button = document.createElement("button");
    button.type = "button";
    button.className = "code-copy";
    button.setAttribute("aria-label", labels.copy);
    // The label is drawn by CSS so it adds no text nodes (inline comments count text offsets).
    button.dataset.label = labels.copy;
    button.addEventListener("click", () => void navigator.clipboard.writeText(source).catch(labels.onCopyError));
    pre.append(button);

    if (language === "mermaid") {
      void renderMermaid(source)
        .then((svg) => {
          const figure = document.createElement("div");
          figure.className = "mermaid-diagram";
          figure.innerHTML = svg;
          pre.before(figure);
          pre.hidden = true;
        })
        .catch(() => {
          pre.title = labels.invalid;
        });
    } else if (language && lowlight.registered(language)) {
      code.replaceChildren(...(lowlight.highlight(language, source).children as HastNode[]).map(toDom));
    }
  }
}
