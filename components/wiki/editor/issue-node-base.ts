import { Node } from "@tiptap/core";

export type IssueChipData = {
  projectKey: string;
  number: number;
  title: string;
  status: string;
};

const STATUSES = ["todo", "in_progress", "done"] as const;

export function chipStatus(value: unknown): string {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value) ? value : "todo";
}

/** A workspace status category (todo/doing/done) as the chip's three states. */
export function chipStatusFromCategory(category: string): "todo" | "in_progress" | "done" {
  return category === "done" ? "done" : category === "doing" ? "in_progress" : "todo";
}

/**
 * Server-safe base definition of the inline issue chip (no React node
 * view): used by generateHTML on the server (lib/wiki/render-html.ts).
 * The client file (issue-node.tsx) extends this with the editor face.
 * References also feed backlinks via `issueRefsFromJson`, like issue links.
 */
export const IssueNodeBase = Node.create({
  name: "issue",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      projectKey: {
        default: "",
        parseHTML: (element) => (element.getAttribute("data-project-key") ?? "").toUpperCase(),
        renderHTML: (attributes) => ({ "data-project-key": String(attributes.projectKey ?? "") }),
      },
      number: {
        default: 0,
        parseHTML: (element) => Number.parseInt(element.getAttribute("data-number") ?? "", 10) || 0,
        renderHTML: (attributes) => ({ "data-number": String(attributes.number ?? 0) }),
      },
      title: {
        default: "",
        parseHTML: (element) => (element.querySelector(".issue-chip-title")?.textContent ?? "").slice(0, 255),
        renderHTML: () => ({}),
      },
      status: {
        default: "todo",
        parseHTML: (element) => chipStatus(element.getAttribute("data-status")),
        renderHTML: (attributes) => ({ "data-status": chipStatus(attributes.status) }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-issue]",
        // Malformed markup stays plain text instead of an atom that fails validation on save.
        getAttrs: (element) => {
          const projectKey = (element.getAttribute("data-project-key") ?? "").toUpperCase();
          const number = Number.parseInt(element.getAttribute("data-number") ?? "", 10);
          if (!/^[A-Za-z][A-Za-z0-9]{0,9}$/.test(projectKey) || !Number.isInteger(number) || number < 1 || number > 999_999_999)
            return false;
          return { projectKey, number };
        },
      },
    ];
  },

  renderText({ node }) {
    const attrs = node.attrs as IssueChipData;
    return `${attrs.projectKey}-${attrs.number}`;
  },

  renderHTML({ node }) {
    const attrs = node.attrs as IssueChipData;
    const children: unknown[] = [["span", { class: "issue-chip-key" }, `${attrs.projectKey}-${attrs.number}`]];
    if (attrs.title) children.push(["span", { class: "issue-chip-title" }, attrs.title]);
    return [
      "span",
      {
        class: "issue-chip",
        "data-issue": "",
        "data-project-key": String(attrs.projectKey ?? ""),
        "data-number": String(attrs.number ?? 0),
        "data-status": chipStatus(attrs.status),
      },
      ...children,
    ];
  },
});
