import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { TextAlign } from "@tiptap/extension-text-align";
import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { AudioNode } from "./audio-node";
import { CodeBlockNode } from "./code-block-node";
import { CollapsibleNode } from "./collapsible-node";
import { DiagramNode } from "./diagram-node";
import { createEmojiSuggestion } from "./emoji";
import { SafeHighlight } from "./highlight";
import { IssueNode } from "./issue-node";
import { LinkEmbedNode } from "./link-embed-node";
import { MentionNodeBase } from "./mention-node-base";
import { Panel } from "./panel";
import { SafeTableCell, SafeTableHeader, TablePasteGuard } from "./safe-table";
import { SketchNode } from "./sketch-node";
import { VideoNode } from "./video-node";

/**
 * The single extension list for every TipTap surface (issue descriptions, the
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
  Image,
  SafeHighlight,
  TextAlign.configure({ types: ["heading", "paragraph"], defaultAlignment: undefined }),
  Panel,
  IssueNode,
  MentionNodeBase,
  LinkEmbedNode,
  DiagramNode,
  SketchNode,
  VideoNode,
  AudioNode,
  CollapsibleNode,
];

export const editorExtensions = (placeholder: string): Extensions => [
  ...contentExtensions,
  createEmojiSuggestion(),
  Placeholder.configure({ placeholder }),
];
