import type { Extensions } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { TextAlign } from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import { AudioNodeBase } from "./audio-node-base";
import { CollapsibleNodeBase } from "./collapsible-node-base";
import { DiagramNodeBase } from "./diagram-node-base";
import { SafeHighlight } from "./highlight";
import { LinkEmbedNodeBase } from "./link-embed-node-base";
import { ChildPagesMacroNodeBase, TocMacroNodeBase } from "./macro-node-bases";
import { MentionNodeBase } from "./mention-node-base";
import { PageLinkNodeBase } from "./page-link-node-base";
import { Panel } from "./panel";
import { SafeTableCell, SafeTableHeader } from "./safe-table";
import { SketchNodeBase } from "./sketch-node-base";
import { TicketNodeBase } from "./ticket-node-base";
import { VideoNodeBase } from "./video-node-base";

/**
 * Server-safe rendering extension list: the same nodes/marks the editor
 * uses (see extensions.ts), but built on the base node definitions with
 * no React node views, so generateHTML can run in a Server Component
 * (lib/wiki/render-html.ts). tests/wiki/content-extensions.test.ts pins
 * the schema node/mark sets of the two lists together.
 */
export const contentExtensions: Extensions = [
  StarterKit,
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ tableCell: false, tableHeader: false }),
  SafeTableCell,
  SafeTableHeader,
  SafeHighlight,
  TextAlign.configure({ types: ["heading", "paragraph"], defaultAlignment: undefined }),
  Image,
  Panel,
  TicketNodeBase,
  MentionNodeBase,
  PageLinkNodeBase,
  LinkEmbedNodeBase,
  DiagramNodeBase,
  SketchNodeBase,
  VideoNodeBase,
  AudioNodeBase,
  CollapsibleNodeBase,
  TocMacroNodeBase,
  ChildPagesMacroNodeBase,
];
