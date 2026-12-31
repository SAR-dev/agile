// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";

const helpers = vi.hoisted(() => ({
  insertCollapsible: vi.fn(),
  pickAndInsertVideos: vi.fn(),
  pickAndInsertAudio: vi.fn(),
  insertPageLink: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: helpers.toastError } }));

vi.mock("@/components/wiki/editor/collapsible-node", () => ({ insertCollapsible: helpers.insertCollapsible }));
vi.mock("@/components/wiki/editor/video-node", () => ({ pickAndInsertVideos: helpers.pickAndInsertVideos }));
vi.mock("@/components/wiki/editor/audio-node", () => ({ pickAndInsertAudio: helpers.pickAndInsertAudio }));
vi.mock("@/components/wiki/editor/page-link-node", () => ({ insertPageLink: helpers.insertPageLink }));

const t = (key: string) => key;
const full = () => resolveCapabilities({ preset: "full", upload: true, searchTickets: true, searchPages: true });

/** Records the chain calls a command makes against a fake TipTap editor. */
function fakeEditor(inTable = false) {
  const calls: { name: string; args: unknown[] }[] = [];
  const chain = new Proxy(
    {},
    {
      get(_target, name: string) {
        return (...args: unknown[]) => {
          if (name !== "run") calls.push({ name, args });
          return chain;
        };
      },
    },
  );
  const editor = {
    chain: () => chain,
    isActive: (name: string) => name === "table" && inTable,
  } as unknown as Editor;
  return { editor, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("insertCommandsFor", () => {
  it("runs formatting and block commands against the editor", () => {
    const commands = insertCommandsFor({ capabilities: full(), t });
    const byId = new Map(commands.map((command) => [command.id, command]));
    for (const [id, expected, args] of [
      ["heading1", "toggleHeading", [{ level: 1 }]],
      ["heading2", "toggleHeading", [{ level: 2 }]],
      ["heading3", "toggleHeading", [{ level: 3 }]],
      ["bulletList", "toggleBulletList", []],
      ["orderedList", "toggleOrderedList", []],
      ["blockquote", "toggleBlockquote", []],
      ["codeBlock", "toggleCodeBlock", []],
      ["divider", "setHorizontalRule", []],
      ["taskList", "toggleTaskList", []],
    ] as const) {
      const { editor, calls } = fakeEditor();
      byId.get(id)?.run(editor);
      expect(calls).toContainEqual({ name: "focus", args: [] });
      expect(calls).toContainEqual({ name: expected, args: [...args] });
    }
  });

  it("inserts panel, table and macro nodes, and refuses a nested table", () => {
    const byId = new Map(insertCommandsFor({ capabilities: full(), t }).map((command) => [command.id, command]));
    const panel = fakeEditor();
    byId.get("panel")?.run(panel.editor);
    expect(panel.calls).toContainEqual({
      name: "insertContent",
      args: [{ type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph" }] }],
    });

    const table = fakeEditor();
    byId.get("table")?.run(table.editor);
    expect(table.calls).toContainEqual({ name: "insertTable", args: [{ rows: 2, cols: 2, withHeaderRow: true }] });

    const nested = fakeEditor(true);
    byId.get("table")?.run(nested.editor);
    expect(nested.calls).toHaveLength(0);

    const macros = fakeEditor();
    byId.get("toc")?.run(macros.editor);
    byId.get("childPages")?.run(macros.editor);
    expect(macros.calls).toContainEqual({ name: "insertContent", args: [{ type: "tocMacro" }] });
    expect(macros.calls).toContainEqual({ name: "insertContent", args: [{ type: "childPagesMacro" }] });
  });

  it("delegates collapsible, video and audio inserts to their helpers", () => {
    const onUploadImage = vi.fn();
    const commands = insertCommandsFor({ capabilities: full(), t, onUploadImage });
    const byId = new Map(commands.map((command) => [command.id, command]));
    const { editor } = fakeEditor();
    byId.get("collapsible")?.run(editor);
    byId.get("video")?.run(editor);
    byId.get("audio")?.run(editor);
    expect(helpers.insertCollapsible).toHaveBeenCalledWith(editor);
    expect(helpers.pickAndInsertVideos).toHaveBeenCalledWith(editor, onUploadImage, "videoUploadFailed");
    expect(helpers.pickAndInsertAudio).toHaveBeenCalledWith(editor, onUploadImage, "audioUploadFailed");
  });

  it("inserts a ticket chip or page link only after the picker resolves", async () => {
    const chip = { projectKey: "ENG", number: 12, title: "Bug" };
    const onPickTicket = vi.fn().mockResolvedValueOnce(chip).mockResolvedValueOnce(null);
    const onPickPage = vi.fn().mockResolvedValueOnce({ id: "page-1" }).mockResolvedValueOnce(null);
    const byId = new Map(insertCommandsFor({ capabilities: full(), t, onPickTicket, onPickPage }).map((command) => [command.id, command]));
    const first = fakeEditor();
    byId.get("ticket")?.run(first.editor);
    await vi.waitFor(() => expect(first.calls).toContainEqual({ name: "insertContent", args: [{ type: "ticket", attrs: chip }] }));
    const emptyTicket = fakeEditor();
    byId.get("ticket")?.run(emptyTicket.editor);
    await vi.waitFor(() => expect(onPickTicket).toHaveBeenCalledTimes(2));
    expect(emptyTicket.calls).toHaveLength(0);

    byId.get("pageLink")?.run(first.editor);
    await vi.waitFor(() => expect(helpers.insertPageLink).toHaveBeenCalledWith(first.editor, { id: "page-1" }));
    const emptyPage = fakeEditor();
    byId.get("pageLink")?.run(emptyPage.editor);
    await vi.waitFor(() => expect(onPickPage).toHaveBeenCalledTimes(2));
    expect(helpers.insertPageLink).toHaveBeenCalledTimes(1);
  });

  it("opens the file picker for images and inserts each successful upload", async () => {
    const inputs: (HTMLInputElement & { onchange: (() => Promise<void>) | null })[] = [];
    const createElement = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag !== "input") throw new Error(`Unexpected element ${tag}`);
      const input = {
        type: "",
        accept: "",
        multiple: false,
        files: null as FileList | null,
        onchange: null as (() => Promise<void>) | null,
        click: vi.fn(),
      };
      inputs.push(input as unknown as HTMLInputElement & { onchange: (() => Promise<void>) | null });
      return input as unknown as HTMLInputElement;
    });
    try {
      const onUploadImage = vi
        .fn()
        .mockResolvedValueOnce("https://example.test/one.png")
        .mockRejectedValueOnce(new Error("too big"))
        .mockRejectedValueOnce("unknown failure");
      const byId = new Map(insertCommandsFor({ capabilities: full(), t, onUploadImage }).map((command) => [command.id, command]));
      const { editor, calls } = fakeEditor();
      byId.get("image")?.run(editor);

      const input = inputs[0];
      expect(input?.type).toBe("file");
      expect(input?.accept).toBe("image/*");
      expect(input?.multiple).toBe(true);
      expect(input?.click).toHaveBeenCalledTimes(1);

      Object.defineProperty(input, "files", {
        value: [new File(["a"], "a.png"), new File(["b"], "b.png"), new File(["c"], "c.png")],
      });
      await input?.onchange?.();
      expect(onUploadImage).toHaveBeenCalledTimes(3);
      expect(calls).toContainEqual({ name: "setImage", args: [{ src: "https://example.test/one.png" }] });
      expect(helpers.toastError).toHaveBeenNthCalledWith(1, "too big");
      expect(helpers.toastError).toHaveBeenNthCalledWith(2, "imageUploadFailed");
    } finally {
      createElement.mockRestore();
    }
  });

  it("omits capability-gated commands when the host cannot support them", () => {
    const noCaps = new Set(insertCommandsFor({ capabilities: resolveCapabilities({ preset: "full" }), t }).map((c) => c.id));
    expect(noCaps.has("video")).toBe(false);
    expect(noCaps.has("audio")).toBe(false);
    expect(noCaps.has("ticket")).toBe(false);
    expect(noCaps.has("pageLink")).toBe(false);
    expect(noCaps.has("panel")).toBe(true);

    const comment = new Set(
      insertCommandsFor({
        capabilities: resolveCapabilities({ preset: "comment", upload: true, searchTickets: true }),
        t,
        onUploadImage: vi.fn(),
        onPickTicket: vi.fn(),
      }).map((c) => c.id),
    );
    expect(comment.has("ticket")).toBe(true);
    expect(comment.has("heading1")).toBe(false);
    expect(comment.has("table")).toBe(false);
    expect(comment.has("panel")).toBe(false);
    expect(comment.has("taskList")).toBe(false);
    expect(comment.has("pageLink")).toBe(false);
  });
});
