"use client";

import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { chipStatus, type TicketChipData, TicketNodeBase } from "./ticket-node-base";

export { chipStatus, type TicketChipData };

/** Editor face of the chip; mirrors `renderHTML` in ticket-node-base.ts so edit and published views match. */
function TicketChipView({ node }: NodeViewProps) {
  const attrs = node.attrs as TicketChipData;
  return (
    <NodeViewWrapper
      as="span"
      className="ticket-chip"
      data-ticket=""
      data-project-key={attrs.projectKey}
      data-number={attrs.number}
      data-status={chipStatus(attrs.status)}
      contentEditable={false}
    >
      <span className="ticket-chip-key">
        {attrs.projectKey}-{attrs.number}
      </span>
      {attrs.title ? <span className="ticket-chip-title">{attrs.title}</span> : null}
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const TicketNode = TicketNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(TicketChipView);
  },
});
