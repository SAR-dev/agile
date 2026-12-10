"use client";

import { Node, type NodeViewProps, ReactNodeViewRenderer } from "@tiptap/react";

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

/** Editor face of the chip; mirrors `renderHTML` below so edit and published views match. */
function IssueChipView({ node }: NodeViewProps) {
  const attrs = node.attrs as IssueChipData;
  return (
    <span
      className="issue-chip"
      data-issue=""
      data-project-key={attrs.projectKey}
      data-number={attrs.number}
      data-status={chipStatus(attrs.status)}
      contentEditable={false}
    >
      <span className="issue-chip-key">
        {attrs.projectKey}-{attrs.number}
      </span>
      {attrs.title ? <span className="issue-chip-title">{attrs.title}</span> : null}
    </span>
  );
}

/**
 * Inline issue chip (the Jira-macro equivalent): an atom referencing one issue.
 * `title`/`status` are a snapshot taken at insert time for the editor face; the
 * published view refreshes them from the page's related-issue data when present
 * (see `useWikiPageContent`), and marks unknown issues muted instead of linking.
 * References also feed backlinks via `issueRefsFromJson`, like issue links.
 */
export const IssueNode = Node.create({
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
        parseHTML: (element) => element.querySelector(".issue-chip-title")?.textContent ?? "",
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
    return [{ tag: "span[data-issue]" }];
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

  addNodeView() {
    return ReactNodeViewRenderer(IssueChipView);
  },
});
