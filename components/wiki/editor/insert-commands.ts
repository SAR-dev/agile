import type { Editor } from "@tiptap/react";
import {
  CircleDot,
  FileText,
  FolderTree,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Info,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  ListTree,
  Minus,
  Music,
  Quote,
  SquareCode,
  Table2,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { pickAndInsertAudio } from "./audio-node";
import { type EditorCapabilities, type EditorFeature, featureEnabled } from "./capabilities";
import { insertCollapsible } from "./collapsible-node";
import { insertPageLink } from "./page-link-node";
import type { TicketChipData } from "./ticket-node";
import type { InsertCommand } from "./toolbar";
import { pickAndInsertVideos } from "./video-node";

/** Opens the system file picker for images and inserts what was chosen. */
function pickAndInsertImages(editor: Editor, upload: (file: File) => Promise<string | null>, failureMessage: string): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.onchange = async () => {
    for (const file of Array.from(input.files ?? [])) {
      try {
        const url = await upload(file);
        if (url) editor.chain().focus().setImage({ src: url }).run();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : failureMessage);
      }
    }
  };
  input.click();
}

/**
 * The insertable blocks every full editor offers, built once so the ticket
 * description, the create-ticket dialog and the wiki page cannot drift apart.
 * An entry is left out when its capability is missing (no uploader, no ticket
 * search), so the menu never lists an insert that cannot work.
 */
export function insertCommandsFor({
  capabilities,
  t,
  onUploadImage,
  onPickTicket,
  onPickPage,
}: {
  capabilities: EditorCapabilities;
  /** Translator for the `editor` namespace. */
  t: (key: string) => string;
  onUploadImage?: (file: File) => Promise<string | null>;
  onPickTicket?: () => Promise<TicketChipData | null>;
  onPickPage?: () => Promise<{ id: string } | null>;
}): InsertCommand[] {
  const enabled = (feature: EditorFeature) => featureEnabled(capabilities, feature);
  const upload = enabled("image") ? onUploadImage : undefined;
  const commands: InsertCommand[] = [];
  if (enabled("headings")) {
    commands.push(
      { id: "heading1", title: t("heading1"), icon: Heading1, run: (current) => current.chain().focus().toggleHeading({ level: 1 }).run() },
      { id: "heading2", title: t("heading2"), icon: Heading2, run: (current) => current.chain().focus().toggleHeading({ level: 2 }).run() },
      { id: "heading3", title: t("heading3"), icon: Heading3, run: (current) => current.chain().focus().toggleHeading({ level: 3 }).run() },
    );
  }
  commands.push(
    { id: "bulletList", title: t("bulletList"), icon: List, run: (current) => current.chain().focus().toggleBulletList().run() },
    { id: "orderedList", title: t("numberedList"), icon: ListOrdered, run: (current) => current.chain().focus().toggleOrderedList().run() },
    { id: "blockquote", title: t("quote"), icon: Quote, run: (current) => current.chain().focus().toggleBlockquote().run() },
  );
  if (enabled("panel")) {
    commands.push({
      id: "panel",
      title: t("insertPanel"),
      icon: Info,
      run: (current: Editor) =>
        current
          .chain()
          .focus()
          .insertContent({ type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph" }] })
          .run(),
    });
  }
  if (enabled("collapsible")) {
    commands.push({ id: "collapsible", title: t("insertCollapsible"), icon: ListCollapse, run: (current) => insertCollapsible(current) });
  }
  if (upload) {
    commands.push(
      {
        id: "image",
        title: t("insertImage"),
        icon: ImageIcon,
        run: (current) => pickAndInsertImages(current, upload, t("imageUploadFailed")),
      },
      {
        id: "video",
        title: t("insertVideo"),
        icon: Video,
        run: (current) => pickAndInsertVideos(current, upload, t("videoUploadFailed")),
      },
      {
        id: "audio",
        title: t("insertAudio"),
        icon: Music,
        run: (current) => pickAndInsertAudio(current, upload, t("audioUploadFailed")),
      },
    );
  }
  if (enabled("table")) {
    commands.push({
      id: "table",
      title: t("insertTable"),
      icon: Table2,
      run: (current: Editor) => {
        // Tables do not nest: inside a cell this is a no-op.
        if (current.isActive("table")) return;
        current.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
      },
    });
  }
  if (enabled("ticketChip") && onPickTicket) {
    commands.push({
      id: "ticket",
      title: t("insertTicket"),
      icon: CircleDot,
      run: (current: Editor) => {
        void onPickTicket().then((chip) => {
          if (chip) current.chain().focus().insertContent({ type: "ticket", attrs: chip }).run();
        });
      },
    });
  }
  if (enabled("pageLink") && onPickPage) {
    commands.push({
      id: "pageLink",
      title: t("insertPageLink"),
      icon: FileText,
      run: (current: Editor) => {
        void onPickPage().then((page) => {
          if (page) insertPageLink(current, page);
        });
      },
    });
  }
  if (enabled("macros")) {
    commands.push(
      {
        id: "toc",
        title: t("insertToc"),
        icon: ListTree,
        run: (current: Editor) => current.chain().focus().insertContent({ type: "tocMacro" }).run(),
      },
      {
        id: "childPages",
        title: t("insertChildPages"),
        icon: FolderTree,
        run: (current: Editor) => current.chain().focus().insertContent({ type: "childPagesMacro" }).run(),
      },
    );
  }
  commands.push({
    id: "codeBlock",
    title: t("codeBlock"),
    icon: SquareCode,
    run: (current) => current.chain().focus().toggleCodeBlock().run(),
  });
  if (enabled("divider")) {
    commands.push({
      id: "divider",
      title: t("insertDivider"),
      icon: Minus,
      run: (current) => current.chain().focus().setHorizontalRule().run(),
    });
  }
  if (enabled("taskList")) {
    commands.push({
      id: "taskList",
      title: t("taskList"),
      icon: ListTodo,
      run: (current) => current.chain().focus().toggleTaskList().run(),
    });
  }
  return commands;
}
