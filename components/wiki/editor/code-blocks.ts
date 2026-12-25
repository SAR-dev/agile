import { common, createLowlight } from "lowlight";
import type { ResolvedTheme } from "@/lib/theme";
import { renderPlantUml } from "./plantuml";

export const lowlight = createLowlight(common);
export const CODE_LANGUAGES = ["plaintext", "mermaid", "plantuml", ...lowlight.listLanguages().filter((l) => l !== "plaintext")].filter(
  (l, i, all) => all.indexOf(l) === i,
);
lowlight.register("mermaid", () => ({ contains: [] }));
lowlight.register("plantuml", () => ({ contains: [] }));

let diagramCount = 0;

/** Renders Mermaid source to SVG. Loaded on demand; sandbox mode renders in a sandboxed iframe with no script execution. */
export async function renderMermaid(source: string, theme: ResolvedTheme = "light"): Promise<string> {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "sandbox", theme: theme === "dark" ? "dark" : "neutral" });
  await mermaid.parse(source);
  diagramCount += 1;
  return (await mermaid.render(`mermaid-${diagramCount}`, source)).svg;
}

export type DiagramLanguage = "mermaid" | "plantuml";

export const isDiagramLanguage = (language: string | undefined): language is DiagramLanguage =>
  language === "mermaid" || language === "plantuml";

/** Draws a diagram block as a detached element, ready to be placed next to its source. */
export async function renderDiagram(language: DiagramLanguage, source: string, theme: ResolvedTheme = "light"): Promise<HTMLElement> {
  const figure = document.createElement("div");
  figure.className = `${language}-diagram`;
  if (language === "mermaid") {
    // SVG produced by Mermaid in sandbox mode.
    figure.innerHTML = await renderMermaid(source, theme);
  } else {
    const image = document.createElement("img");
    image.src = await renderPlantUml(source);
    image.alt = "PlantUML";
    // Callers may print straight after, so wait until the image can be painted.
    await image.decode?.().catch(() => {});
    figure.append(image);
  }
  return figure;
}

type HastNode = { type: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };

function toDom(node: HastNode): Node {
  if (node.type === "text") return document.createTextNode(node.value ?? "");
  const span = document.createElement("span");
  if (Array.isArray(node.properties?.className)) span.className = node.properties.className.join(" ");
  span.append(...(node.children ?? []).map(toDom));
  return span;
}

const COPY_ICON_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';

type CodeBlockLabels = {
  copy: string;
  preview: string;
  code: string;
  invalid: Record<DiagramLanguage, string>;
  onCopyError: () => void;
};

// Labels are drawn by CSS from data-label so they add no text nodes (inline comments count text offsets).
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, label?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (label !== undefined) node.dataset.label = label;
  return node;
}

function headerButton(name: string, label?: string) {
  const button = element("button", "code-block-button", label);
  button.type = "button";
  button.setAttribute("aria-label", name);
  return button;
}

/** Highlights code, adds a header and draws diagram blocks in already sanitized, read-only HTML. */
export function decorateCodeBlocks(root: HTMLElement, labels: CodeBlockLabels, theme: ResolvedTheme = "light"): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const code of root.querySelectorAll<HTMLElement>("pre > code")) {
    const pre = code.parentElement as HTMLElement;
    if (pre.dataset.decorated) continue;
    pre.dataset.decorated = "true";
    const source = code.textContent ?? "";
    const language = /language-([\w+#-]+)/.exec(code.className)?.[1];

    const block = element("div", "code-block");
    const header = element("div", "code-block-header");
    const actions = element("div", "code-block-actions");
    const copy = headerButton(labels.copy);
    copy.title = labels.copy;
    copy.innerHTML = COPY_ICON_SVG;
    copy.addEventListener("click", () => void navigator.clipboard.writeText(source).catch(labels.onCopyError));
    actions.append(copy);
    header.append(element("span", "code-block-language", language ?? "plaintext"), actions);
    pre.before(block);
    block.append(header, pre);

    if (isDiagramLanguage(language)) {
      const preview = element("div", "code-block-preview");
      const toggles = (["preview", "code"] as const).map((view) => {
        const button = headerButton(labels[view], labels[view]);
        button.addEventListener("click", () => show(view));
        return [view, button] as const;
      });
      const show = (view: "preview" | "code") => {
        block.dataset.view = view;
        for (const [name, button] of toggles) button.setAttribute("aria-pressed", String(name === view));
      };
      // The source stays visible until the diagram (or its error) is ready.
      const ready = (child: HTMLElement) => {
        preview.append(child);
        block.append(preview);
        copy.before(...toggles.map(([, button]) => button));
        show("preview");
      };
      pending.push(
        renderDiagram(language, source, theme)
          .then(ready)
          .catch(() => {
            block.dataset.failed = "";
            ready(element("p", "code-block-error", labels.invalid[language]));
          }),
      );
    } else if (language && lowlight.registered(language)) {
      code.replaceChildren(...(lowlight.highlight(language, source).children as HastNode[]).map(toDom));
    }
  }
  return Promise.all(pending).then(() => undefined);
}
