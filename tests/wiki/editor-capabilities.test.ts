import { describe, expect, it } from "vitest";
import { can, type EditorCapabilities, featureEnabled, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";

describe("resolveCapabilities", () => {
  it("defaults everything off, so a surface never inherits a capability by accident", () => {
    expect(resolveCapabilities()).toEqual({
      preset: "full",
      upload: false,
      searchTickets: false,
      searchMembers: false,
      searchPages: false,
      fetchLinkEmbed: false,
      ai: false,
    });
  });

  it("keeps the preset and every explicitly stated capability", () => {
    expect(resolveCapabilities({ preset: "comment", upload: true, searchTickets: true })).toMatchObject({
      preset: "comment",
      upload: true,
      searchTickets: true,
      searchMembers: false,
    });
  });

  it("lets an explicit false override a callback-derived default", () => {
    expect(resolveCapabilities({ upload: false, fetchLinkEmbed: true })).toMatchObject({ upload: false, fetchLinkEmbed: true });
  });
});

describe("can", () => {
  it("reads one capability from the resolved object", () => {
    const capabilities = resolveCapabilities({ upload: true });
    expect(can(capabilities, "upload")).toBe(true);
    expect(can(capabilities, "ai")).toBe(false);
  });
});

describe("featureEnabled", () => {
  const host = (overrides: Partial<EditorCapabilities> = {}) =>
    resolveCapabilities({
      upload: true,
      searchTickets: true,
      searchMembers: true,
      searchPages: true,
      fetchLinkEmbed: true,
      ai: true,
      ...overrides,
    });

  it("offers the full set on the full preset when the host supports it", () => {
    for (const feature of [
      "headings",
      "taskList",
      "table",
      "panel",
      "collapsible",
      "highlight",
      "alignment",
      "divider",
      "slashMenu",
      "linkEmbed",
    ] as const) {
      expect(featureEnabled(host(), feature), feature).toBe(true);
    }
  });

  it("keeps comments light by preset, not by capability", () => {
    const comment = host({ preset: "comment" });
    for (const feature of [
      "headings",
      "taskList",
      "table",
      "panel",
      "collapsible",
      "highlight",
      "alignment",
      "divider",
      "slashMenu",
      "linkEmbed",
    ] as const) {
      expect(featureEnabled(comment, feature), feature).toBe(false);
    }
    for (const feature of [
      "bold",
      "italic",
      "strike",
      "code",
      "bulletList",
      "orderedList",
      "quote",
      "codeBlock",
      "link",
      "bubbleMenu",
      "emoji",
    ] as const) {
      expect(featureEnabled(comment, feature), feature).toBe(true);
    }
  });

  it("gates upload-dependent blocks on the upload capability", () => {
    const noUpload = host({ upload: false });
    for (const feature of ["image", "video", "audio", "diagram", "sketch"] as const) {
      expect(featureEnabled(noUpload, feature), feature).toBe(false);
      expect(featureEnabled(host(), feature), feature).toBe(true);
    }
  });

  it("gates ticket chips, page links, mentions, link embeds and the AI draft on their capabilities", () => {
    expect(featureEnabled(host({ searchTickets: false }), "ticketChip")).toBe(false);
    expect(featureEnabled(host({ searchPages: false }), "pageLink")).toBe(false);
    expect(featureEnabled(host({ searchMembers: false }), "mention")).toBe(false);
    expect(featureEnabled(host({ fetchLinkEmbed: false }), "linkEmbed")).toBe(false);
    expect(featureEnabled(host({ ai: false }), "aiDraft")).toBe(false);
    expect(featureEnabled(host(), "ticketChip")).toBe(true);
    expect(featureEnabled(host(), "pageLink")).toBe(true);
    expect(featureEnabled(host(), "mention")).toBe(true);
  });

  it("never gates a plain formatting control on a capability", () => {
    for (const feature of ["bold", "italic", "underline", "strike", "code", "quote", "codeBlock", "link"] as const) {
      expect(featureEnabled(resolveCapabilities(), feature), feature).toBe(true);
    }
  });
});

describe("insertCommandsFor", () => {
  const t = (key: string) => key;
  const ids = (input: Parameters<typeof insertCommandsFor>[0]) => insertCommandsFor(input).map((command) => command.id);

  it("leaves out attachment and ticket inserts a host cannot support (the template editor)", () => {
    const listed = ids({ capabilities: resolveCapabilities({ searchMembers: true }), t });
    expect(listed).toEqual(expect.arrayContaining(["table", "panel", "codeBlock"]));
    for (const missing of ["video", "audio", "ticket"]) expect(listed, missing).not.toContain(missing);
  });

  it("adds them back when upload and ticket search exist", () => {
    const listed = ids({
      capabilities: resolveCapabilities({ upload: true, searchTickets: true }),
      t,
      onUploadImage: async () => null,
      onPickTicket: async () => null,
    });
    expect(listed).toEqual(expect.arrayContaining(["video", "audio", "ticket"]));
  });

  it("keeps the comment preset free of full-only blocks", () => {
    const listed = ids({ capabilities: resolveCapabilities({ preset: "comment" }), t });
    for (const fullOnly of ["heading1", "heading2", "heading3", "divider", "taskList", "panel", "collapsible"]) {
      expect(listed, fullOnly).not.toContain(fullOnly);
    }
  });
});
