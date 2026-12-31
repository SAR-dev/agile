// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoBlock } from "@/components/tickets/video-block";
import { resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";
import { EditorShell } from "@/components/wiki/editor-shell";
import { plainEditorJson } from "@/lib/editor/plain-json";
import en from "@/messages/en.json";

const ID = "123e4567-e89b-12d3-a456-426614174000";

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, ai: en.ai, common: en.common }}>
      {node}
    </NextIntlClientProvider>
  );
}

const collapsibleDoc = {
  type: "doc",
  content: [
    {
      type: "collapsible",
      attrs: { title: "Rollout notes" },
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hidden until opened" }] }],
    },
  ],
};

// jsdom answers "" for every type, so Vidstack would find no provider. Pretend the browser plays
// everything except AVI, which is what the unsupported-format test relies on.
// It also needs a few browser APIs jsdom lacks (cue objects and the observers the player uses).
class StubObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
class StubVTTCue {
  constructor(
    public startTime: number,
    public endTime: number,
    public text: string,
  ) {}
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubObserver);
  vi.stubGlobal("ResizeObserver", StubObserver);
  vi.stubGlobal("VTTCue", StubVTTCue);
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation((type) => (type.includes("msvideo") ? "" : "maybe"));
});

/** The player's own media element; the default layout adds a hidden `<video>` for slider previews. */
function playerVideo(container: HTMLElement): HTMLVideoElement | null {
  return container.querySelector("[data-media-provider] video");
}

/** Vidstack hands the URL to the element as a `<source>` child rather than a `src` attribute. */
function playerSrc(container: HTMLElement): string | null | undefined {
  return playerVideo(container)?.querySelector("source")?.getAttribute("src");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VideoBlock", () => {
  it("shows a Vidstack player and a download link", async () => {
    const { container } = render(withIntl(<VideoBlock src="/a.webm" downloadUrl="/a.webm?download=1" mimeType="video/webm" />));
    expect(container.querySelector("[data-media-player]")).not.toBeNull();
    await waitFor(() => expect(playerSrc(container)).toBe("/a.webm"));
    expect(screen.getByRole("link", { name: "Download video" }).getAttribute("href")).toBe("/a.webm?download=1");
    expect(screen.queryByText(/can't be played/)).toBeNull();
  });

  it("replaces the player with the failed-load message, keeping the download link", async () => {
    const { container } = render(withIntl(<VideoBlock src="/missing.mp4" downloadUrl="/missing.mp4?download=1" mimeType="video/mp4" />));
    await waitFor(() => expect(playerVideo(container)).not.toBeNull());
    const video = playerVideo(container) as HTMLVideoElement;
    // Vidstack ignores an error event unless the element reports one, as a real failed load does,
    // and only listens once its provider has finished setting up, so the event is repeated until it lands.
    Object.defineProperty(video, "error", { value: { code: 4, message: "unsupported source" }, configurable: true });
    await waitFor(() => {
      fireEvent.error(video);
      expect(container.querySelector("[data-media-player]")).toBeNull();
    });
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Download video" })).toBeTruthy();
  });

  it("skips loading a type the browser cannot play and says so", async () => {
    // jsdom's canPlayType answers "" for everything, which is what an unsupported type looks like.
    const { container } = render(withIntl(<VideoBlock src="/a.avi" downloadUrl="/a.avi?download=1" mimeType="video/x-msvideo" />));
    await waitFor(() => expect(container.querySelector("[data-media-player]")).toBeNull());
    expect(screen.getByText(/can't be played in your browser/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Download video" })).toBeTruthy();
  });

  it("offers Remove only when the surface supplies it", () => {
    let removed = 0;
    const { rerender } = render(withIntl(<VideoBlock src="/a.webm" downloadUrl="/a.webm" />));
    expect(screen.queryByRole("button", { name: "Remove video" })).toBeNull();
    rerender(withIntl(<VideoBlock src="/a.webm" downloadUrl="/a.webm" onRemove={() => (removed += 1)} />));
    fireEvent.click(screen.getByRole("button", { name: "Remove video" }));
    expect(removed).toBe(1);
  });
});

describe("collapsible section in the editor", () => {
  it("starts closed when reading and opens on demand, without touching the document", async () => {
    let editor: Editor | null = null;
    const { container } = render(withIntl(<EditorShell editable={false} content={collapsibleDoc} onReady={(ready) => (editor = ready)} />));
    const toggle = await screen.findByRole("button", { name: "Expand section" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".wiki-collapsible-body")?.hasAttribute("hidden")).toBe(true);
    expect(screen.getByText("Rollout notes")).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Collapse section" }).getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".wiki-collapsible-body")?.hasAttribute("hidden")).toBe(false);
    // Stored documents go through plainEditorJson, which drops unset attributes (e.g. TextAlign's undefined).
    const ready = editor as Editor | null;
    if (!ready) throw new Error("editor was not ready");
    expect(plainEditorJson(ready)).toEqual(collapsibleDoc);
  });

  it("is open while editing and stores only an edited title", async () => {
    let editor: Editor | null = null;
    const { container } = render(withIntl(<EditorShell content={collapsibleDoc} onReady={(ready) => (editor = ready)} />));
    const title = (await screen.findByLabelText("Section title")) as HTMLInputElement;
    expect(title.value).toBe("Rollout notes");
    expect(container.querySelector(".wiki-collapsible-body")?.hasAttribute("hidden")).toBe(false);

    fireEvent.change(title, { target: { value: "Rollback plan" } });
    await waitFor(() => expect((editor as Editor | null)?.getJSON().content?.[0]?.attrs).toEqual({ title: "Rollback plan" }));
  });

  it("inserts an empty section via the shared insert command", async () => {
    let editor: Editor | null = null;
    render(withIntl(<EditorShell content="<p>Intro</p>" onReady={(ready) => (editor = ready)} />));
    await waitFor(() => expect(editor).not.toBeNull());
    const commands = insertCommandsFor({
      capabilities: resolveCapabilities({ preset: "full" }),
      t: (key: string) => (en.editor as unknown as Record<string, string>)[key] ?? key,
    });
    commands.find((command) => command.id === "collapsible")?.run(editor!);
    await waitFor(() => {
      const types = (editor!.getJSON().content ?? []).map((node) => node.type);
      expect(types).toContain("collapsible");
    });
  });
});

describe("video block in the editor", () => {
  const videoDoc = { type: "doc", content: [{ type: "video", attrs: { attachmentId: ID } }] };

  it("plays the attachment and links the forced download", async () => {
    const { container } = render(withIntl(<EditorShell editable={false} content={videoDoc} />));
    await waitFor(() => expect(playerSrc(container)).toBe(`/api/attachments/${ID}/download`));
    expect(screen.getByRole("link", { name: "Download video" }).getAttribute("href")).toBe(`/api/attachments/${ID}/download?download=1`);
    expect(screen.queryByRole("button", { name: "Remove video" })).toBeNull();
  });

  it("lets the author remove it", async () => {
    let editor: Editor | null = null;
    render(withIntl(<EditorShell content={videoDoc} onReady={(ready) => (editor = ready)} />));
    fireEvent.click(await screen.findByRole("button", { name: "Remove video" }));
    await waitFor(() => expect(JSON.stringify((editor as Editor | null)?.getJSON())).not.toContain('"video"'));
  });
});
