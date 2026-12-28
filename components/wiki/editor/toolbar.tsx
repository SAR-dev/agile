"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import type { LucideIcon } from "lucide-react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  CircleDot,
  Code2,
  GitBranch,
  Highlighter,
  Image as ImageIcon,
  Info,
  Italic,
  Link2,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  PenTool,
  Plus,
  Sparkles,
  Strikethrough,
  Table2,
  Underline,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { fetchDiagramsUrl } from "@/components/tickets/diagram-editor-frame";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { AudioInsertButton } from "./audio-node";
import { type EditorCapabilities, type EditorFeature, featureEnabled } from "./capabilities";
import { insertCollapsible } from "./collapsible-node";
import { insertDiagramBlock } from "./diagram-node";
import { insertSketchBlock } from "./sketch-node";
import { setDiagramInsertLabel, setSketchInsertLabel } from "./slash-menu";
import { TableControls } from "./table-controls";
import type { TicketChipData } from "./ticket-node";
import { ToolButton, ToolSeparator } from "./tool-button";
import { VideoInsertButton } from "./video-node";

/** Toolbar highlight palette; the stored mark keeps the hex color. */
const HIGHLIGHT_COLORS = [
  { color: "#fef08a", label: "highlightYellow" },
  { color: "#bbf7d0", label: "highlightGreen" },
  { color: "#bfdbfe", label: "highlightBlue" },
  { color: "#fbcfe8", label: "highlightPink" },
  { color: "#fecaca", label: "highlightRed" },
] as const;

/** One insertable block, shared by the "+ Insert" menu, the `+` floating menu and `/` commands. */
export type InsertCommand = {
  id: string;
  title: string;
  icon: LucideIcon;
  run: (editor: Editor) => void;
};

export function InsertDropdown({ editor, commands, children }: { editor: Editor; commands: InsertCommand[]; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {commands.map((command) => {
          const Icon = command.icon;
          return (
            <DropdownMenuItem key={command.id} onSelect={() => command.run(editor)}>
              <Icon className="size-4" /> {command.title}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type EditorToolbarProps = {
  className?: string;
  editor: Editor;
  /** What this surface can do; every control below is shown only when its feature is enabled. */
  capabilities: EditorCapabilities;
  /** Insertable blocks for the "+ Insert" menu. Omitted when the surface has no menu. */
  insertCommands?: InsertCommand[];
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Opens the caller's ticket picker for the `#` chip control. */
  onPickTicket?: () => Promise<TicketChipData | null>;
  /** AI assist button; `onAiAssist` receives a snapshot of the editor text. */
  onAiAssist?: (currentText: string) => void;
  aiLabel?: string;
  fullWidth?: boolean;
  onToggleFullWidth?: () => void;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
  rightSlot?: React.ReactNode;
};

/**
 * The one editor toolbar, used by wiki pages and ticket descriptions alike.
 * Capability-gated: a host that cannot upload, search tickets or draft with AI
 * simply does not see those controls, and narrow widths fall back to the
 * overflow menus.
 */
/** Tracks whether a horizontally scrollable element is clipped on either side. */
function useOverflowEdges<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const [edges, setEdges] = React.useState({ start: false, end: false });
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () =>
      setEdges({
        start: element.scrollLeft > 1,
        end: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      });
    update();
    element.addEventListener("scroll", update, { passive: true });
    // jsdom (tests) has no ResizeObserver; the scroll listener still covers it there.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);
  return { ref, edges };
}

export function EditorToolbar({
  editor,
  capabilities,
  insertCommands = [],
  onUploadImage,
  onPickTicket,
  onAiAssist,
  aiLabel,
  fullWidth = false,
  onToggleFullWidth,
  linkOpen,
  onLinkOpenChange,
  rightSlot,
  className,
}: EditorToolbarProps) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const enabled = (feature: EditorFeature) => featureEnabled(capabilities, feature);
  const upload = enabled("image") ? onUploadImage : undefined;
  // Re-render on every transaction so `isActive` states stay current.
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });

  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const [linkValue, setLinkValue] = React.useState("");
  const { ref: toolsRef, edges: toolsEdges } = useOverflowEdges<HTMLDivElement>();

  React.useEffect(() => {
    if (linkOpen) setLinkValue(String(editor.getAttributes("link").href ?? ""));
  }, [linkOpen, editor]);

  // The slash menu is built outside React (createSlashSuggestion); hand it the
  // localized diagram label for its appended insert command.
  React.useEffect(() => {
    setDiagramInsertLabel(te("diagramInsert"));
    setSketchInsertLabel(te("sketchInsert"));
  }, [te]);

  const insertDiagram = async () => {
    if (!(await fetchDiagramsUrl())) {
      toast.error(te("diagramUnconfiguredBody"));
      return;
    }
    insertDiagramBlock(editor);
  };

  const isHeading = (level: 1 | 2 | 3) => editor.isActive("heading", { level });
  const styleLabel = isHeading(1)
    ? te("heading1")
    : isHeading(2)
      ? te("heading2")
      : isHeading(3)
        ? te("heading3")
        : editor.isActive("blockquote")
          ? te("quote")
          : editor.isActive("codeBlock")
            ? te("codeBlock")
            : te("normalText");

  const listTools: { label: string; icon: LucideIcon; active: boolean; onClick: () => void }[] = [
    {
      label: te("bulletList"),
      icon: List,
      active: editor.isActive("bulletList"),
      onClick: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: te("numberedList"),
      icon: ListOrdered,
      active: editor.isActive("orderedList"),
      onClick: () => editor.chain().focus().toggleOrderedList().run(),
    },
    ...(enabled("taskList")
      ? [
          {
            label: te("taskList"),
            icon: ListTodo,
            active: editor.isActive("taskList"),
            onClick: () => editor.chain().focus().toggleTaskList().run(),
          },
        ]
      : []),
  ];

  const insertTable = () => editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
  // An unset alignment renders left, so the menu marks it as such.
  const currentAlign = editor.getAttributes("heading").textAlign ?? editor.getAttributes("paragraph").textAlign ?? "left";

  const uploadImages = (files: FileList | null) => {
    const selected = Array.from(files ?? []);
    void (async () => {
      for (const file of selected) {
        try {
          const url = await onUploadImage?.(file);
          if (url) editor.chain().focus().setImage({ src: url }).run();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : te("imageUploadFailed"));
        }
      }
    })();
  };

  return (
    <div
      role="toolbar"
      aria-label={te("toolbar")}
      data-slot="wiki-toolbar"
      className={cn("sticky top-0 z-20 flex flex-wrap items-center gap-x-2 gap-y-1 bg-background px-2 py-1.5", className)}
    >
      {/* Wide screens: one row, tools left, page actions right. Narrow screens: page actions (save state, Done, Publish) on top so Publish is never clipped, and the tools scroll sideways on their own row below. */}
      <div className="relative order-2 min-w-0 basis-full md:order-1 md:flex-1 md:basis-0">
        <div ref={toolsRef} className="flex items-center gap-0.5 overflow-x-auto pr-2 [scrollbar-width:none]">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-sm font-normal">
                {styleLabel} <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuCheckboxItem
                checked={editor.isActive("paragraph") && !isHeading(1) && !isHeading(2) && !isHeading(3)}
                onCheckedChange={(checked) => {
                  if (checked) editor.chain().focus().setParagraph().run();
                }}
              >
                {te("normalText")}
              </DropdownMenuCheckboxItem>
              {enabled("headings")
                ? ([1, 2, 3] as const).map((level) => (
                    <DropdownMenuCheckboxItem
                      key={level}
                      checked={isHeading(level)}
                      onCheckedChange={() => editor.chain().focus().toggleHeading({ level }).run()}
                    >
                      {te(level === 1 ? "heading1" : level === 2 ? "heading2" : "heading3")}
                    </DropdownMenuCheckboxItem>
                  ))
                : null}
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={editor.isActive("blockquote")}
                onCheckedChange={() => editor.chain().focus().toggleBlockquote().run()}
              >
                {te("quote")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={editor.isActive("codeBlock")}
                onCheckedChange={() => editor.chain().focus().toggleCodeBlock().run()}
              >
                {te("codeBlock")}
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <ToolSeparator />

          <ToolButton label={te("bold")} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton label={te("italic")} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic className="size-4" />
          </ToolButton>
          {enabled("underline") ? (
            <ToolButton
              label={te("underline")}
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <Underline className="size-4" />
            </ToolButton>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ToolButton label={te("moreFormatting")}>
                <MoreHorizontal className="size-4" />
              </ToolButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => editor.chain().focus().toggleStrike().run()}>
                <Strikethrough className="size-4" /> {te("strikethrough")}
                {editor.isActive("strike") ? <Check className="size-4 ml-auto" /> : null}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => editor.chain().focus().toggleCode().run()}>
                <Code2 className="size-4" /> {te("inlineCode")}
                {editor.isActive("code") ? <Check className="size-4 ml-auto" /> : null}
              </DropdownMenuItem>
              {enabled("alignment") ? (
                <>
                  <DropdownMenuSeparator />
                  {(
                    [
                      ["left", AlignLeft, te("alignLeft")],
                      ["center", AlignCenter, te("alignCenter")],
                      ["right", AlignRight, te("alignRight")],
                      ["justify", AlignJustify, te("alignJustify")],
                    ] as const
                  ).map(([align, Icon, label]) => (
                    <DropdownMenuItem key={align} onSelect={() => editor.chain().focus().setTextAlign(align).run()}>
                      <Icon className="size-4" /> {label}
                      {currentAlign === align ? <Check className="size-4 ml-auto" /> : null}
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
              {enabled("highlight") ? (
                <>
                  <DropdownMenuSeparator />
                  {HIGHLIGHT_COLORS.map(({ color, label }) => (
                    <DropdownMenuItem key={color} onSelect={() => editor.chain().focus().toggleHighlight({ color }).run()}>
                      <span aria-hidden="true" className="size-4 rounded-sm border border-border" style={{ backgroundColor: color }} />
                      {te(label)}
                      {editor.isActive("highlight", { color }) ? <Check className="size-4 ml-auto" /> : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem onSelect={() => editor.chain().focus().unsetHighlight().run()}>
                    <Highlighter className="size-4" /> {te("clearHighlight")}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>

          <ToolSeparator />

          {/* Lists and table collapse into the overflow menu on narrow screens. */}
          <span className="hidden items-center gap-0.5 md:flex">
            {listTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <ToolButton key={tool.label} label={tool.label} active={tool.active} onClick={tool.onClick}>
                  <Icon className="size-4" />
                </ToolButton>
              );
            })}
            {enabled("table") && !editor.isActive("table") ? (
              <ToolButton label={te("insertTable")} onClick={insertTable}>
                <Table2 className="size-4" />
              </ToolButton>
            ) : null}
            {enabled("divider") ? (
              <ToolButton label={te("insertDivider")} onClick={() => editor.chain().focus().setHorizontalRule().run()}>
                <Minus className="size-4" />
              </ToolButton>
            ) : null}
            {enabled("panel") ? (
              <ToolButton
                label={te("insertPanel")}
                onClick={() =>
                  editor
                    .chain()
                    .focus()
                    .insertContent({ type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph" }] })
                    .run()
                }
              >
                <Info className="size-4" />
              </ToolButton>
            ) : null}
            {enabled("collapsible") ? (
              <ToolButton label={te("insertCollapsible")} onClick={() => insertCollapsible(editor)}>
                <ListCollapse className="size-4" />
              </ToolButton>
            ) : null}
            {enabled("ticketChip") && onPickTicket ? (
              <ToolButton
                label={te("insertTicket")}
                onClick={() =>
                  void onPickTicket().then((chip) => {
                    if (chip) editor.chain().focus().insertContent({ type: "ticket", attrs: chip }).run();
                  })
                }
              >
                <CircleDot className="size-4" />
              </ToolButton>
            ) : null}
          </span>
          {editor.isActive("table") ? <TableControls editor={editor} /> : null}

          <span className="md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ToolButton label={tc("more")}>
                  <MoreHorizontal className="size-4" />
                </ToolButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {listTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <DropdownMenuItem key={tool.label} onSelect={tool.onClick}>
                      <Icon className="size-4" /> {tool.label}
                      {tool.active ? <Check className="size-4 ml-auto" /> : null}
                    </DropdownMenuItem>
                  );
                })}
                {enabled("table") && !editor.isActive("table") ? (
                  <DropdownMenuItem onSelect={insertTable}>
                    <Table2 className="size-4" /> {te("insertTable")}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </span>

          <ToolSeparator />

          <Popover open={linkOpen} onOpenChange={onLinkOpenChange}>
            <PopoverTrigger asChild>
              <ToolButton label={te("addLink")} active={editor.isActive("link")}>
                <Link2 className="size-4" />
              </ToolButton>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
              <form
                className="flex items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const href = linkValue.trim();
                  if (href) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
                  onLinkOpenChange(false);
                  setLinkValue("");
                }}
              >
                <Input
                  aria-label={te("linkUrl")}
                  placeholder={te("linkPlaceholder")}
                  value={linkValue}
                  onChange={(event) => setLinkValue(event.target.value)}
                  className="h-7 min-w-0 flex-1"
                  autoFocus
                />
                <Button type="submit" size="sm">
                  {te("apply")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    onLinkOpenChange(false);
                  }}
                >
                  {te("remove")}
                </Button>
              </form>
            </PopoverContent>
          </Popover>

          {upload ? (
            <>
              {enabled("diagram") ? (
                <ToolButton label={te("diagramInsert")} onClick={() => void insertDiagram()}>
                  <GitBranch className="size-4" />
                </ToolButton>
              ) : null}
              {enabled("sketch") ? (
                <ToolButton label={te("sketchInsert")} onClick={() => insertSketchBlock(editor)}>
                  <PenTool className="size-4" />
                </ToolButton>
              ) : null}
              <ToolButton label={te("insertImage")} onClick={() => imageInputRef.current?.click()}>
                <ImageIcon className="size-4" />
              </ToolButton>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                aria-label={te("insertImage")}
                tabIndex={-1}
                onChange={(event) => {
                  uploadImages(event.target.files);
                  event.target.value = "";
                }}
              />
              {enabled("video") ? <VideoInsertButton editor={editor} upload={upload} /> : null}
              {enabled("audio") ? <AudioInsertButton editor={editor} upload={upload} /> : null}
            </>
          ) : null}

          {insertCommands.length > 0 ? (
            <InsertDropdown editor={editor} commands={insertCommands}>
              <Button type="button" size="sm" variant="subtle" className="ml-1 h-7 gap-1">
                <Plus className="size-4" /> {te("insert")} <ChevronDown className="size-4" />
              </Button>
            </InsertDropdown>
          ) : null}
        </div>
        {/* Scroll hints: the tool strip scrolls sideways with no scrollbar, so fade the clipped edge. */}
        {toolsEdges.start ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-linear-to-r from-background to-transparent"
          />
        ) : null}
        {toolsEdges.end ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-linear-to-l from-background to-transparent"
          />
        ) : null}
      </div>

      <div className="order-1 flex min-w-0 basis-full items-center justify-end gap-2 empty:hidden md:order-2 md:basis-auto md:shrink-0">
        {enabled("aiDraft") && onAiAssist ? (
          <ToolButton label={aiLabel ?? te("toolbar")} onClick={() => onAiAssist(editor.getText())}>
            <Sparkles className="size-4" />
          </ToolButton>
        ) : null}
        {onToggleFullWidth ? (
          <ToolButton label={te("fullWidth")} active={fullWidth} onClick={onToggleFullWidth} aria-pressed={fullWidth}>
            {fullWidth ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </ToolButton>
        ) : null}
        {rightSlot}
      </div>
    </div>
  );
}
