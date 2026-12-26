// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePageDraft } from "@/app/w/[ws]/wiki/[space]/[pageId]/edit/use-draft-lifecycle";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/actions/wiki-pages", () => ({
  publishAction: vi.fn(async () => ({ ok: true, data: { versionNumber: 2, conflict: false } })),
  saveDraftAction: vi.fn(),
  discardDraftAction: vi.fn(),
}));
vi.mock("@/app/actions/attachments", () => ({ deleteAttachmentAction: vi.fn() }));
vi.mock("@/lib/editor/plain-json", () => ({ plainEditorJson: () => ({ type: "doc" }) }));

describe("usePageDraft publish", () => {
  // The page stays mounted after publishing, so leftover state would greet the next "Edit".
  it("clears the pending flag and closes the dialog", async () => {
    const onPublished = vi.fn();
    const { result } = renderHook(() =>
      usePageDraft({
        workspaceSlug: "demo",
        workspaceId: "w",
        spaceKey: "DOCS",
        pageId: "p",
        savedTitle: "Welcome",
        publishedContentJson: null,
        baseVersionId: null,
        editorRef: { current: {} as never },
        onDiscarded: vi.fn(),
        onPublished,
      }),
    );

    await act(() => result.current.publish(false));

    expect(result.current.publishing).toBe(false);
    expect(onPublished).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/w/demo/wiki/DOCS/p");
  });
});
