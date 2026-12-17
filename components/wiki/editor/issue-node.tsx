"use client";

import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { chipStatus, type IssueChipData, IssueNodeBase } from "./issue-node-base";

export { chipStatus, type IssueChipData };

/** Editor face of the chip; mirrors `renderHTML` in issue-node-base.ts so edit and published views match. */
function IssueChipView({ node }: NodeViewProps) {
  const attrs = node.attrs as IssueChipData;
  return (
    <NodeViewWrapper
      as="span"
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
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const IssueNode = IssueNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(IssueChipView);
  },
});
