// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { DiagramStorageExtension, diagramStorage, insertDiagramBlock } from "@/components/wiki/editor/diagram-node";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";
import { insertSketchBlock } from "@/components/wiki/editor/sketch-node";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

describe("diagram and sketch insertion", () => {
  it("exposes an empty storage object and extends the editor schema", () => {
    const extension = DiagramStorageExtension;
    expect(extension.name).toBe("diagramStorage");
    expect(diagramStorage({ storage: {} } as never)).toEqual({});
    const storage = { diagramStorage: { uploadDiagramFile: vi.fn() } };
    expect(diagramStorage({ storage } as never)).toBe(storage.diagramStorage);
  });

  it("inserts placeholder diagram and sketch nodes through the shared editor", async () => {
    const onUploadImage = vi.fn(async () => "/api/attachments/att-1/download");
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Start</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const editor = result.current!;
    insertDiagramBlock(editor);
    await waitFor(() => expect(editor.getJSON().content?.map((node) => node.type)).toContain("diagram"));
    expect(diagramStorage(editor).uploadDiagramFile).toBeTypeOf("function");
    insertSketchBlock(editor);
    await waitFor(() => expect(editor.getJSON().content?.map((node) => node.type)).toContain("sketch"));
  });

  it("uses the diagram upload callback to resolve the attachment id", async () => {
    const id = "00000000-0000-4000-a000-000000000009";
    const onUploadImage = vi.fn(async () => `/api/attachments/${id}/download`);
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Start</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const upload = diagramStorage(result.current!).uploadDiagramFile;
    expect(upload).toBeTypeOf("function");
    await expect(upload?.(new File(["svg"], "d.svg", { type: "image/svg+xml" }))).resolves.toBe(id);
  });
});

describe("insertCommandsFor", () => {
  const t = (key: string) => (en.editor as unknown as Record<string, string>)[key] ?? key;

  it("offers no media commands without an upload callback", () => {
    const commands = insertCommandsFor({ capabilities: resolveCapabilities({ preset: "full" }), t });
    expect(commands.map((command) => command.id)).not.toContain("image");
    expect(commands.map((command) => command.id)).not.toContain("video");
  });

  it("offers the media commands when an uploader is present", () => {
    const commands = insertCommandsFor({
      capabilities: resolveCapabilities({ preset: "full", upload: true }),
      t,
      onUploadImage: vi.fn(async () => null),
    });
    expect(commands.map((command) => command.id)).toEqual(
      expect.arrayContaining(["image", "video", "audio", "table", "toc", "childPages"]),
    );
  });

  it("hides macros and ticket chips for restricted presets", () => {
    const commands = insertCommandsFor({ capabilities: resolveCapabilities({ preset: "notes" }), t });
    expect(commands.map((command) => command.id)).not.toContain("toc");
    expect(commands.map((command) => command.id)).not.toContain("ticket");
  });
});
