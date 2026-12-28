import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { TextAlign } from "@tiptap/extension-text-align";
import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { NOTE_DENIED_NODES } from "@/lib/notes/content";
import { AudioNode } from "./audio-node";
import { CodeBlockNode } from "./code-block-node";
import { CollapsibleNode } from "./collapsible-node";
import { DiagramNode } from "./diagram-node";
import { createEmojiSuggestion } from "./emoji";
import { SafeHighlight } from "./highlight";
import { LinkEmbedNode } from "./link-embed-node";
import { ChildPagesMacroNode, TocMacroNode } from "./macro-nodes";
import { MarkdownPaste } from "./markdown-paste";
import { MentionNodeBase } from "./mention-node-base";
import { PageLinkNode } from "./page-link-node";
import { Panel } from "./panel";
import { SafePaste } from "./safe-paste";
import { SafeTableCell, SafeTableHeader, TablePasteGuard } from "./safe-table";
import { SketchNode } from "./sketch-node";
import { TicketNode } from "./ticket-node";
import { VideoNode } from "./video-node";

/**
 * The single extension list for every TipTap surface (ticket descriptions, the
 * wiki page editor and the published wiki view).
 *
 * `generateHTML` drops any node the rendering list and the editor list
 * disagree on, so the view must render with exactly this set — never a
 * second copy. The placeholder extension is editor-only and therefore kept
 * out of `contentExtensions`.
 */
export const contentExtensions: Extensions = [
  StarterKit.configure({ codeBlock: false }),
  CodeBlockNode,
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ tableCell: false, tableHeader: false }),
  SafeTableCell,
  SafeTableHeader,
  TablePasteGuard,
  SafePaste,
  MarkdownPaste,
  Image,
  SafeHighlight,
  TextAlign.configure({ types: ["heading", "paragraph"], defaultAlignment: undefined }),
  Panel,
  TicketNode,
  MentionNodeBase,
  PageLinkNode,
  LinkEmbedNode,
  DiagramNode,
  SketchNode,
  VideoNode,
  AudioNode,
  CollapsibleNode,
  TocMacroNode,
  ChildPagesMacroNode,
];

export const editorExtensions = (placeholder: string): Extensions => [
  ...contentExtensions,
  createEmojiSuggestion(),
  Placeholder.configure({ placeholder }),
];

/**
 * Blocks a comment can never hold. The server validator
 * (`lib/comments/rich-text.ts`, COMMENT_NODE_TYPES) enforces the same subset,
 * so the editor cannot offer something a comment would refuse to save.
 */
const COMMENT_EXCLUDED = new Set([
  // TableKit is the wrapper that brings table, tableRow, tableCell and tableHeader.
  "tableKit",
  "tableCell",
  "tableHeader",
  "tablePasteGuard",
  "panel",
  "mention",
  "pageLink",
  "linkEmbed",
  "diagram",
  "sketch",
  "video",
  "audio",
  "collapsible",
  "tocMacro",
  "childPagesMacro",
  "highlight",
  "textAlign",
  "taskList",
  "taskItem",
]);

/**
 * The comment preset: the shared node list minus the blocks a comment cannot
 * hold, with StarterKit's heading, rule and underline turned off. StarterKit is
 * one bundled extension, so it is replaced by a reconfigured copy rather than
 * filtered; every other node is taken from the shared list unchanged.
 */
export function commentExtensions(placeholder: string): Extensions {
  return [
    ...contentExtensions.filter((extension) => extension.name !== "starterKit" && !COMMENT_EXCLUDED.has(extension.name)),
    StarterKit.configure({ codeBlock: false, heading: false, underline: false, horizontalRule: false }),
    createEmojiSuggestion(),
    Placeholder.configure({ placeholder }),
  ];
}

/**
 * The notes preset: the shared list without the nodes a private note refuses
 * (`lib/notes/content.ts`), so pasted or typed content cannot create one.
 */
export const noteExtensions = (placeholder: string): Extensions =>
  editorExtensions(placeholder).filter((extension) => !NOTE_DENIED_NODES.includes(extension.name));
